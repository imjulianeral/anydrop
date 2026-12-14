defmodule PhemeraWeb.BackofficeControllerTest do
  use PhemeraWeb.ConnCase, async: true

  alias Phemera.Accounts
  alias Phemera.Auth
  alias Phemera.Auth.Identity
  alias Phemera.Auth.User
  alias Phemera.Billing
  alias Phemera.Billing.Invoice
  alias Phemera.Repo
  alias Phemera.Sharing
  alias Phemera.Teams

  setup do
    Plug.CSRFProtection.delete_csrf_token()
    :ok
  end

  @paths ~w(/auth/backoffice/operator /auth/backoffice/overview /auth/backoffice/users)

  describe "access" do
    test "an operator is told who they are" do
      operator = user("Operator", operator: true, email: "op@example.com")

      assert %{"operator" => %{"name" => "Operator", "email" => "op@example.com"}} =
               operator |> signed_in() |> get("/auth/backoffice/operator") |> json_response(200)
    end

    test "nobody gets in without a session" do
      for path <- @paths do
        assert %{"code" => "unauthenticated"} = build_conn() |> get(path) |> json_response(401)
      end
    end

    test "a signed-in account that isn't an operator is refused" do
      person = user("Person", plan: "multi_team")

      for path <- @paths do
        assert %{"code" => "operator_required"} =
                 person |> signed_in() |> get(path) |> json_response(403)
      end
    end

    test "the session answer never says who is an operator" do
      operator = user("Operator", operator: true)
      body = operator |> signed_in() |> get("/auth/session") |> json_response(200)

      refute Map.has_key?(body["user"], "operator")
    end

    test "the backoffice origin may sign in and out; other origins may not" do
      conn = get(build_conn(), "/auth/session")
      csrf = json_response(conn, 200)["csrf_token"]

      post_from = fn origin ->
        conn
        |> recycle()
        |> put_req_header("origin", origin)
        |> put_req_header("x-csrf-token", csrf)
        |> post("/auth/logout")
      end

      assert post_from.(Auth.backoffice_origin()).status == 200
      assert post_from.(Auth.origin()).status == 200
      assert post_from.("https://backoffice.attacker.example").status == 403
    end
  end

  describe "overview" do
    test "counts accounts, paid plans and sign-in methods" do
      operator = user("Operator", operator: true)
      user("Free")
      pro = user("Pro")
      {:ok, _url} = Billing.checkout(pro, "pro", "month")
      user("Contract", plan: "enterprise")
      old = user("Old", inserted_at: days_ago(45))
      Repo.insert!(%Identity{user_id: old.id, provider: "google", subject: "g-1"})

      Repo.insert!(%Identity{
        user_id: pro.id,
        provider: "email",
        subject: "pro@example.com",
        confirmed_at: DateTime.utc_now()
      })

      Repo.insert!(%Identity{
        user_id: operator.id,
        provider: "email",
        subject: "wait@example.com"
      })

      body = overview(operator, "30")

      assert body["days"] == 30
      assert body["users"]["total"] == 5
      assert body["users"]["new"] == 4
      assert body["users"]["new_previous"] == 1
      assert body["users"]["paid"] == 2

      assert body["users"]["sign_in"] == %{
               "google" => 1,
               "github" => 0,
               "email" => 1,
               "passkey" => 0
             }

      assert Enum.map(body["users"]["by_plan"], &{&1["plan"], &1["count"]}) == [
               {"free", 3},
               {"pro", 1},
               {"team", 0},
               {"multi_team", 0},
               {"enterprise", 1}
             ]

      assert length(body["series"]) == 30
      assert List.last(body["series"])["date"] == Date.to_iso8601(Date.utc_today())
      assert body["series"] |> Enum.map(& &1["signups"]) |> Enum.sum() == 4
      assert hd(body["recent_signups"])["name"] in ~w(Operator Free Pro Contract)
    end

    test "recurring revenue follows live subscriptions at list price" do
      operator = user("Operator", operator: true)
      {:ok, _url} = Billing.checkout(user("Monthly"), "pro", "month")
      {:ok, _url} = Billing.checkout(user("Yearly"), "team", "year")

      owner = user("Owner")
      {:ok, _url} = Billing.checkout(owner, "multi_team", "month")
      owner = Repo.reload!(owner)
      {:ok, _team} = Teams.create(owner, "Crew")
      {:ok, _subscription} = Billing.set_extra_domains(owner, 3)

      ended = user("Ended")
      {:ok, _url} = Billing.checkout(ended, "pro", "month")

      ended
      |> Billing.subscription()
      |> Ecto.Changeset.change(status: "canceled")
      |> Repo.update!()

      leaving = user("Leaving")
      {:ok, _url} = Billing.checkout(leaving, "pro", "year")

      leaving
      |> Billing.subscription()
      |> Ecto.Changeset.change(cancel_at_period_end: true)
      |> Repo.update!()

      body = overview(operator, "30")

      assert body["revenue"]["mrr_cents"] == round(400 + 25_000 / 12 + 5_300 + 4_000 / 12)
      assert body["revenue"]["arr_cents"] == 400 * 12 + 25_000 + 5_300 * 12 + 4_000
      assert body["revenue"]["collecting"] == false

      assert %{
               "active" => 4,
               "canceling" => 1,
               "ended" => 1,
               "monthly" => 2,
               "yearly" => 2,
               "past_due" => 0
             } = Map.delete(body["subscriptions"], "by_plan")

      assert Enum.map(body["subscriptions"]["by_plan"], &{&1["plan"], &1["count"]}) == [
               {"pro", 2},
               {"team", 1},
               {"multi_team", 1}
             ]
    end

    test "revenue collected comes from paid invoices, by period" do
      operator = user("Operator", operator: true)
      payer = user("Payer")
      invoice(payer, "in_now", 2_500, days_ago(1))
      invoice(payer, "in_before", 400, days_ago(40))
      invoice(payer, "in_old", 4_000, days_ago(200))
      invoice(nil, "in_gone", 100, days_ago(2))

      body = overview(operator, "30")

      assert body["revenue"]["total_cents"] == 7_000
      assert body["revenue"]["period_cents"] == 2_600
      assert body["revenue"]["previous_cents"] == 400
      assert body["revenue"]["payments"] == 4
      assert body["series"] |> Enum.map(& &1["revenue_cents"]) |> Enum.sum() == 2_600

      assert [%{"amount_cents" => 2_500, "name" => "Payer"}, %{"name" => nil} | _rest] =
               body["recent_payments"]
    end

    test "product use comes from the daily counters" do
      operator = user("Operator", operator: true)
      {_token, device} = device("Desk", "net-a")
      {:ok, link} = Sharing.create_short_link(device, "https://example.com/a")
      {:ok, _link} = Sharing.consume_short_link(link.code, "view")

      body = overview(operator, "7")

      assert body["days"] == 7
      assert body["activity"]["current"]["links_created"] == 1
      assert body["activity"]["current"]["views"] == 1
      assert body["activity"]["previous"]["views"] == 0
      assert body["activity"]["devices"] == %{"total" => 1, "saved" => 0, "active" => 1}
      assert body["activity"]["live_links"] == 1
      assert List.last(body["series"])["views"] == 1
    end

    test "an unknown range falls back to 30 days" do
      assert overview(user("Operator", operator: true), "12")["days"] == 30
    end
  end

  describe "users" do
    test "lists accounts newest first with their plan, team and sign-in methods" do
      operator = user("Operator", operator: true, inserted_at: days_ago(9))
      owner = user("Ada Owner", email: "ada@example.com", inserted_at: days_ago(3))
      {:ok, _url} = Billing.checkout(owner, "team", "year")
      owner = Repo.reload!(owner)
      {:ok, _team} = Teams.create(owner, "Crew")
      Repo.insert!(%Identity{user_id: owner.id, provider: "google", subject: "g-ada"})
      invoice(owner, "in_ada", 25_000, days_ago(3))
      {_token, desk} = device("Desk", "net-a")
      desk |> Ecto.Changeset.change(user_id: owner.id) |> Repo.update!()
      user("Zed", inserted_at: days_ago(1))

      body = operator |> signed_in() |> get("/auth/backoffice/users") |> json_response(200)

      assert body["total"] == 3
      assert body["page"] == 1
      assert Enum.map(body["users"], & &1["name"]) == ["Zed", "Ada Owner", "Operator"]

      ada = Enum.at(body["users"], 1)
      assert ada["plan"] == "team"
      assert ada["email"] == "ada@example.com"
      assert ada["sign_in"] == ["google"]
      assert ada["team"] == %{"name" => "Crew", "role" => "owner"}
      assert ada["devices"] == 1
      assert ada["paid_cents"] == 25_000
      assert %{"plan" => "team", "interval" => "year", "status" => "active"} = ada["subscription"]
      assert Enum.at(body["users"], 2)["operator"] == true
    end

    test "filters by plan and searches names and addresses literally" do
      operator = user("Operator", operator: true)
      user("Grace Hopper", email: "grace@example.com", plan: "pro")
      user("100% Linus", email: "linus@example.com")

      names = fn query ->
        operator
        |> signed_in()
        |> get("/auth/backoffice/users?" <> URI.encode_query(query))
        |> json_response(200)
        |> Map.fetch!("users")
        |> Enum.map(& &1["name"])
      end

      assert names.(%{"q" => "GRACE@"}) == ["Grace Hopper"]
      assert names.(%{"q" => "hop"}) == ["Grace Hopper"]
      assert names.(%{"plan" => "pro"}) == ["Grace Hopper"]
      assert names.(%{"q" => "0%"}) == ["100% Linus"]
      assert names.(%{"q" => "_"}) == []
      assert length(names.(%{"plan" => "nonsense"})) == 3
    end

    test "pages hold 25 accounts" do
      operator = user("Operator", operator: true)
      for index <- 1..27, do: user("Person #{index}")

      page = fn number ->
        operator
        |> signed_in()
        |> get("/auth/backoffice/users?page=#{number}")
        |> json_response(200)
      end

      assert %{"total" => 28, "page_size" => 25} = page.(1)
      assert length(page.(1)["users"]) == 25
      assert length(page.(2)["users"]) == 3
      assert page.(3)["users"] == []
    end
  end

  defp overview(operator, days) do
    operator |> signed_in() |> get("/auth/backoffice/overview?days=#{days}") |> json_response(200)
  end

  defp signed_in(user) do
    init_test_session(build_conn(), account_token: Auth.issue_token("session", user.id))
  end

  defp user(name, fields \\ []), do: Repo.insert!(struct(%User{name: name}, fields))

  defp device(name, network) do
    {:ok, token, device} =
      Accounts.create_session(%{"id" => Ecto.UUID.generate(), "display_name" => name}, network)

    {token, device}
  end

  defp invoice(user, id, cents, paid_at) do
    Repo.insert!(%Invoice{
      user_id: user && user.id,
      creem_transaction_id: id,
      amount_paid: cents,
      currency: "usd",
      paid_at: DateTime.truncate(paid_at, :second)
    })
  end

  defp days_ago(days), do: DateTime.add(DateTime.utc_now(), -days * 86_400)
end
