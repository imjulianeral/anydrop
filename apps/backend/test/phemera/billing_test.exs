defmodule Phemera.BillingTest do
  use PhemeraWeb.ConnCase, async: true

  alias Phemera.Auth.User
  alias Phemera.Billing
  alias Phemera.Billing.Creem
  alias Phemera.Billing.Invoice
  alias Phemera.Billing.Subscription
  alias Phemera.CustomDomains
  alias Phemera.Repo
  alias Phemera.Teams
  alias Phemera.Teams.Member

  test "local checkout grants the plan, and a second checkout changes it in place" do
    user = user("Buyer")

    assert {:ok, "http://localhost:3000/?billing=success"} =
             Billing.checkout(user, "pro", "month")

    assert Repo.reload!(user).plan == "pro"

    assert {:ok, nil} = Billing.checkout(Repo.reload!(user), "multi_team", "year")
    assert %Subscription{plan: "multi_team", interval: "year"} = Billing.subscription(user)
    assert Repo.reload!(user).plan == "multi_team"
    assert Repo.aggregate(Subscription, :count) == 1
  end

  test "without Creem there's no paid period, so cancelling ends the plan now" do
    user = user("Buyer")
    {:ok, _url} = Billing.checkout(user, "pro", "month")

    assert :ok = Billing.cancel(Repo.reload!(user))
    assert Repo.reload!(user).plan == "free"
    assert %Subscription{status: "canceled"} = Billing.subscription(user)
    assert {:error, :nothing_to_cancel} = Billing.cancel(Repo.reload!(user))
  end

  test "checkout refuses bad choices, teammates and enterprise accounts" do
    user = user("Buyer")
    assert {:error, :invalid_plan} = Billing.checkout(user, "enterprise", "month")
    assert {:error, :invalid_interval} = Billing.checkout(user, "pro", "week")
    assert {:error, :enterprise} = Billing.checkout(user("Big", "enterprise"), "pro", "month")

    owner = user("Owner", "team")
    {:ok, team} = Teams.create(owner, "Crew")
    Repo.insert!(%Member{team_id: team.id, user_id: user.id, role: "member"})
    assert {:error, :team_member} = Billing.checkout(user, "pro", "month")
  end

  test "a smaller plan must fit the team's members and domains" do
    owner = user("Owner")
    {:ok, _url} = Billing.checkout(owner, "multi_team", "month")
    owner = Repo.reload!(owner)
    {:ok, team} = Teams.create(owner, "Crew")

    for hostname <- ["links.acme.com", "go.acme.com"],
        do: {:ok, _domain} = CustomDomains.connect(owner, hostname)

    assert {:error, {:too_many_domains, 1}} = Billing.checkout(owner, "team", "month")
    {:ok, nil} = CustomDomains.remove(owner, "go.acme.com")

    Repo.insert!(%Member{team_id: team.id, user_id: user("Member").id, role: "member"})
    assert {:error, {:too_many_members, 1}} = Billing.checkout(owner, "pro", "month")
    assert {:ok, nil} = Billing.checkout(owner, "team", "month")
  end

  test "Multi Team owners buy extra domains on top of the plan's ten" do
    owner = user("Owner")
    {:ok, _url} = Billing.checkout(owner, "team", "month")
    owner = Repo.reload!(owner)
    {:ok, team} = Teams.create(owner, "Crew")

    assert {:error, :no_extra_domains} = Billing.set_extra_domains(owner, 2)

    {:ok, nil} = Billing.checkout(owner, "multi_team", "month")
    assert {:ok, nil} = Billing.set_extra_domains(owner, 2)
    assert %Subscription{extra_domains: 2} = Billing.subscription(owner)
    assert CustomDomains.allowance(team) == 12

    {:ok, nil} = Billing.checkout(owner, "team", "month")
    assert CustomDomains.allowance(team) == 1
  end

  test "a Creem subscription grants its plan until it ends" do
    user = user("Buyer")

    assert {:ok, %Subscription{plan: "multi_team", interval: "year"} = row} =
             Billing.apply_subscription(creem_subscription(user, "active"))

    assert row.current_period_end == ~U[2027-04-01 00:00:00Z]
    assert Repo.reload!(user).creem_customer_id == "cust_123"
    assert Repo.reload!(user).plan == "multi_team"

    {:ok, _row} = Billing.apply_subscription(creem_subscription(user, "past_due"))
    assert Repo.reload!(user).plan == "multi_team"

    {:ok, row} = Billing.apply_subscription(creem_subscription(user, "scheduled_cancel"))
    assert row.cancel_at_period_end
    assert Repo.reload!(user).plan == "multi_team"

    {:ok, _row} = Billing.apply_subscription(creem_subscription(user, "canceled"))
    assert Repo.reload!(user).plan == "free"
  end

  test "a customer checkout hasn't linked yet is found by the user ID it was given" do
    user = user("Buyer")
    stranger = Map.put(creem_subscription(user, "active"), "metadata", %{})

    assert {:error, :unknown_customer} = Billing.apply_subscription(stranger)
    assert {:ok, %Subscription{}} = Billing.apply_subscription(stranger, user.id)
    assert Repo.reload!(user).creem_customer_id == "cust_123"
  end

  test "an ended older subscription doesn't replace a live one" do
    user = user("Buyer")
    {:ok, _row} = Billing.apply_subscription(creem_subscription(user, "active", "sub_new"))

    assert {:ok, %Subscription{creem_subscription_id: "sub_new"}} =
             Billing.apply_subscription(creem_subscription(user, "canceled", "sub_old"))

    assert Repo.reload!(user).plan == "multi_team"
  end

  test "the extra-domain subscription sets the units bought, and its end drops them" do
    user = user("Owner")
    {:ok, _plan} = Billing.apply_subscription(creem_subscription(user, "active"))
    addon = creem_subscription(user, "active", "sub_domains", "extra_domain_year", 3)

    assert {:ok, %Subscription{extra_domains: 3, creem_extra_subscription_id: "sub_domains"}} =
             Billing.apply_subscription(addon)

    assert Billing.extra_domains(user.id) == 3
    assert Repo.reload!(user).plan == "multi_team"

    {:ok, _row} =
      Billing.apply_subscription(
        creem_subscription(user, "canceled", "sub_older", "extra_domain_year", 9)
      )

    assert Billing.extra_domains(user.id) == 3

    {:ok, row} = Billing.apply_subscription(%{addon | "status" => "canceled"})
    assert %Subscription{extra_domains: 0, creem_extra_subscription_id: nil} = row
    assert Repo.reload!(user).plan == "multi_team"
  end

  test "Creem never takes enterprise away, and unknown customers and products are ignored" do
    user = user("Big", "enterprise")
    {:ok, _row} = Billing.apply_subscription(creem_subscription(user, "canceled"))
    assert Repo.reload!(user).plan == "enterprise"

    stranger = creem_subscription(%User{id: Ecto.UUID.generate()}, "active")

    assert {:error, :unknown_customer} =
             Billing.apply_subscription(Map.put(stranger, "customer", %{"id" => "cust_x"}))

    assert {:error, :unknown_product} =
             Billing.apply_subscription(creem_subscription(user, "active", "sub_1", "gift_card"))

    assert {:error, :invalid_subscription} = Billing.apply_subscription(%{})
  end

  test "the webhook endpoint needs the Worker's secret" do
    Application.put_env(:phemera, :billing_secret, "worker-secret")
    on_exit(fn -> Application.delete_env(:phemera, :billing_secret) end)

    post = fn token, body ->
      build_conn()
      |> put_req_header("authorization", "Bearer " <> token)
      |> post("/internal/billing/creem", body)
    end

    assert post.("wrong", %{subscription: "sub_123"}) |> json_response(401)
    assert post.("worker-secret", %{subscription: "sub_123"}) |> json_response(503)
    assert post.("worker-secret", %{invoice: "in_123"}) |> json_response(400)
  end

  test "a paid transaction is recorded once, for the customer it belongs to" do
    user = user("Payer")
    user |> Ecto.Changeset.change(creem_customer_id: "cust_123") |> Repo.update!()

    paid = %{
      "id" => "tran_1",
      "object" => "transaction",
      "status" => "paid",
      "amount" => 2_500,
      "amount_paid" => 3_025,
      "currency" => "USD",
      "customer" => "cust_123",
      "created_at" => 1_790_000_600_000
    }

    assert {:ok, %Invoice{amount_paid: 3_025, currency: "usd"} = invoice} =
             Billing.apply_transaction(paid)

    assert invoice.user_id == user.id
    assert invoice.paid_at == DateTime.from_unix!(1_790_000_600)

    assert {:ok, %Invoice{}} = Billing.apply_transaction(paid)
    assert Repo.aggregate(Invoice, :count) == 1

    Repo.delete!(user)
    assert %Invoice{user_id: nil, amount_paid: 3_025} = Repo.one!(Invoice)
  end

  test "a subscription payment, which carries no customer, is recorded for the subscriber" do
    user = user("Payer")

    paid = %{
      "id" => "tran_2",
      "status" => "paid",
      "amount_paid" => 400,
      "currency" => "USD",
      "customer" => nil
    }

    assert {:error, :unknown_customer} = Billing.apply_transaction(paid)
    assert {:ok, %Invoice{user_id: user_id}} = Billing.apply_transaction(paid, user.id)
    assert user_id == user.id
  end

  test "transactions that collected nothing or belong to someone else aren't recorded" do
    user = user("Payer")
    user |> Ecto.Changeset.change(creem_customer_id: "cust_123") |> Repo.update!()

    transaction = %{
      "id" => "tran_1",
      "amount_paid" => 400,
      "currency" => "usd",
      "customer" => "cust_123"
    }

    assert {:ok, nil} = Billing.apply_transaction(Map.put(transaction, "status", "pending"))

    assert {:ok, nil} =
             Billing.apply_transaction(
               %{transaction | "amount_paid" => 0}
               |> Map.put("status", "paid")
             )

    assert {:error, :unknown_customer} =
             Billing.apply_transaction(
               %{transaction | "customer" => "cust_x"}
               |> Map.put("status", "paid")
             )

    assert {:error, :invalid_transaction} = Billing.apply_transaction(%{})
    assert Repo.aggregate(Invoice, :count) == 0
  end

  test "test keys use Creem's test API unless an URL is configured" do
    assert Creem.api_url("creem_test_abc") == "https://test-api.creem.io"
    assert Creem.api_url("creem_abc") == "https://api.creem.io"
    assert Creem.api_url("creem_test_abc", "http://127.0.0.1:4010") == "http://127.0.0.1:4010"
    assert Creem.api_url("creem_test_abc", "") == "https://test-api.creem.io"
  end

  defp user(name, plan \\ "free"), do: Repo.insert!(%User{name: name, plan: plan})

  defp creem_subscription(user, status, id \\ "sub_123", key \\ "multi_team_year", units \\ 1) do
    %{
      "id" => id,
      "object" => "subscription",
      "status" => status,
      "customer" => %{"id" => "cust_123", "object" => "customer"},
      "product" => %{"id" => "prod_#{key}", "metadata" => %{"plan_key" => key}},
      "items" => [%{"id" => "sitem_#{id}", "product_id" => "prod_#{key}", "units" => units}],
      "current_period_end_date" => "2027-04-01T00:00:00.000Z",
      "metadata" => %{"user_id" => user.id}
    }
  end
end
