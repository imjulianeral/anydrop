defmodule Phemera.BillingCreemTest do
  use PhemeraWeb.ConnCase, async: false

  alias Phemera.Auth.User
  alias Phemera.Billing
  alias Phemera.Billing.Invoice
  alias Phemera.Billing.Subscription
  alias Phemera.CreemFixture
  alias Phemera.CustomDomains
  alias Phemera.Repo
  alias Phemera.Teams

  setup do: CreemFixture.start()

  test "a first subscription goes through Creem checkout, tagged with the buyer", %{creem: creem} do
    user = Repo.insert!(%User{name: "Ada", email: "ada@example.com"})

    assert {:ok, "https://creem.io/test/checkout/ch_" <> _id} =
             Billing.checkout(user, "team", "year")

    assert [checkout] = CreemFixture.checkouts(creem)

    assert checkout == %{
             "product_id" => "prod_team_year",
             "units" => 1,
             "success_url" => "http://localhost:3000/?billing=success",
             "customer" => %{"email" => "ada@example.com"},
             "metadata" => %{"user_id" => user.id, "kind" => "plan"}
           }

    assert Repo.reload!(user).plan == "free"
    assert Billing.subscription(user) == nil
  end

  test "the webhook sync reads the subscription from Creem and records its payment", %{
    creem: creem
  } do
    user = Repo.insert!(%User{name: "Ada"})
    CreemFixture.put_subscription(creem, id: "sub_1", key: "pro_year", customer: "cust_ada")

    CreemFixture.put_transaction(creem, %{
      "id" => "tran_1",
      "status" => "paid",
      "amount_paid" => 4_000,
      "currency" => "USD",
      "customer" => nil,
      "subscription" => "sub_1",
      "created_at" => 1_790_000_000_000
    })

    Application.put_env(:phemera, :billing_secret, "worker-secret")
    on_exit(fn -> Application.delete_env(:phemera, :billing_secret) end)

    response =
      build_conn()
      |> put_req_header("authorization", "Bearer worker-secret")
      |> post("/internal/billing/creem", %{
        subscription: "sub_1",
        transaction: "tran_1",
        user_id: user.id
      })
      |> json_response(200)

    assert response == %{"ok" => true}
    assert %User{plan: "pro", creem_customer_id: "cust_ada"} = Repo.reload!(user)

    assert %Subscription{creem_subscription_id: "sub_1", plan: "pro", interval: "year"} =
             Billing.subscription(user)

    assert %Invoice{creem_transaction_id: "tran_1", amount_paid: 4_000, user_id: user_id} =
             Repo.one!(Invoice)

    assert user_id == user.id
  end

  test "a subscription for a product that isn't ours is acknowledged and ignored", %{creem: creem} do
    subscription = CreemFixture.put_subscription(creem, id: "sub_x")
    Repo.insert!(%User{name: "Ada", creem_customer_id: "cust_1"})

    assert {:ok, _row} = Billing.sync("sub_x")

    Agent.update(creem, fn state ->
      put_in(state, [:subscriptions, "sub_x"], %{subscription | "product" => "prod_gift"})
      |> put_in([:subscriptions, "sub_x", "items"], [])
    end)

    assert {:error, :unknown_product} = Billing.sync("sub_x")
  end

  test "changing plan upgrades the Creem subscription in place", %{creem: creem} do
    user = subscribed("pro_month", creem)

    assert {:ok, nil} = Billing.checkout(user, "team", "month")

    assert {"POST", "/v1/subscriptions/sub_plan/upgrade",
            %{
              "product_id" => "prod_team_month",
              "update_behavior" => "proration-charge-immediately"
            }} in CreemFixture.requests(creem)

    assert %Subscription{plan: "team", interval: "month"} = Billing.subscription(user)
    assert Repo.reload!(user).plan == "team"
    assert CreemFixture.checkouts(creem) == []
  end

  test "choosing the plan already held calls Creem for nothing", %{creem: creem} do
    user = subscribed("pro_month", creem)
    before = length(CreemFixture.requests(creem))

    assert {:ok, nil} = Billing.checkout(user, "pro", "month")
    assert length(CreemFixture.requests(creem)) == before
  end

  test "extra domains: checkout for the first, units after, cancel at zero", %{creem: creem} do
    owner = subscribed("multi_team_month", creem)
    {:ok, team} = Teams.create(owner, "Crew")

    assert {:ok, "https://creem.io/test/checkout/" <> _id} = Billing.set_extra_domains(owner, 2)

    assert [%{"product_id" => "prod_extra_domain_month", "units" => 2} = checkout] =
             CreemFixture.checkouts(creem)

    assert checkout["metadata"] == %{"user_id" => owner.id, "kind" => "extra_domains"}
    assert checkout["customer"] == %{"id" => "cust_owner"}

    CreemFixture.put_subscription(creem,
      id: "sub_domains",
      key: "extra_domain_month",
      customer: "cust_owner",
      units: 2
    )

    {:ok, _row} = Billing.sync("sub_domains")
    assert CustomDomains.allowance(team) == 12

    assert {:ok, nil} = Billing.set_extra_domains(owner, 5)
    assert %{"items" => [%{"units" => 5}]} = CreemFixture.subscription(creem, "sub_domains")
    assert CustomDomains.allowance(team) == 15
    assert length(CreemFixture.checkouts(creem)) == 1

    assert {:ok, nil} = Billing.set_extra_domains(owner, 0)
    assert %{"status" => "canceled"} = CreemFixture.subscription(creem, "sub_domains")
    assert CustomDomains.allowance(team) == 10

    assert %Subscription{creem_extra_subscription_id: nil, extra_domains: 0} =
             Billing.subscription(owner)
  end

  test "the extra domains follow the plan's interval, and end with Multi Team", %{creem: creem} do
    owner = subscribed("multi_team_month", creem)
    {:ok, team} = Teams.create(owner, "Crew")

    CreemFixture.put_subscription(creem,
      id: "sub_domains",
      key: "extra_domain_month",
      customer: "cust_owner",
      units: 1
    )

    {:ok, _row} = Billing.sync("sub_domains")

    assert {:ok, nil} = Billing.checkout(owner, "multi_team", "year")

    assert %{"product" => "prod_extra_domain_year"} =
             CreemFixture.subscription(creem, "sub_domains")

    assert CustomDomains.allowance(team) == 11

    assert {:ok, nil} = Billing.checkout(owner, "team", "year")
    assert %{"status" => "canceled"} = CreemFixture.subscription(creem, "sub_domains")
    assert CustomDomains.allowance(team) == 1
  end

  test "cancelling schedules the end of the plan and its extra domains for the period's end",
       %{creem: creem} do
    owner = subscribed("multi_team_month", creem)

    CreemFixture.put_subscription(creem,
      id: "sub_domains",
      key: "extra_domain_month",
      customer: "cust_owner",
      units: 2
    )

    {:ok, _row} = Billing.sync("sub_domains")

    assert :ok = Billing.cancel(owner)

    assert {"POST", "/v1/subscriptions/sub_plan/cancel", %{"mode" => "scheduled"}} in CreemFixture.requests(
             creem
           )

    assert {"POST", "/v1/subscriptions/sub_domains/cancel", %{"mode" => "scheduled"}} in CreemFixture.requests(
             creem
           )

    assert %Subscription{status: "scheduled_cancel", cancel_at_period_end: true, extra_domains: 2} =
             Billing.subscription(owner)

    assert Repo.reload!(owner).plan == "multi_team"

    requests = length(CreemFixture.requests(creem))
    assert :ok = Billing.cancel(Repo.reload!(owner))
    assert length(CreemFixture.requests(creem)) == requests

    Agent.update(creem, &put_in(&1, [:subscriptions, "sub_plan", "status"], "canceled"))
    {:ok, _row} = Billing.sync("sub_plan")
    assert Repo.reload!(owner).plan == "free"
    assert %{"status" => "canceled"} = CreemFixture.subscription(creem, "sub_domains")
  end

  test "a plan cancelled in Creem's portal ends its extra domains instead of billing on", %{
    creem: creem
  } do
    owner = with_extra_domains(creem)

    Agent.update(creem, &put_in(&1, [:subscriptions, "sub_plan", "status"], "canceled"))
    assert {:ok, _row} = Billing.sync("sub_plan")

    assert {"POST", "/v1/subscriptions/sub_domains/cancel", %{"mode" => "immediate"}} in CreemFixture.requests(
             creem
           )

    assert %{"status" => "canceled"} = CreemFixture.subscription(creem, "sub_domains")

    assert %Subscription{creem_extra_subscription_id: nil, extra_domains: 0} =
             Billing.subscription(owner)

    assert Repo.reload!(owner).plan == "free"
  end

  test "a plan Creem ends after failed payments ends its extra domains too", %{creem: creem} do
    owner = with_extra_domains(creem)

    Agent.update(creem, &put_in(&1, [:subscriptions, "sub_plan", "status"], "unpaid"))
    assert {:ok, _row} = Billing.sync("sub_plan")

    assert %{"status" => "canceled"} = CreemFixture.subscription(creem, "sub_domains")
    assert Repo.reload!(owner).plan == "free"
  end

  test "extra domains the customer already cancelled aren't cancelled again", %{creem: creem} do
    owner = with_extra_domains(creem)
    Agent.update(creem, &put_in(&1, [:subscriptions, "sub_domains", "status"], "canceled"))
    Agent.update(creem, &put_in(&1, [:subscriptions, "sub_plan", "status"], "canceled"))

    assert {:ok, _row} = Billing.sync("sub_plan")

    refute Enum.any?(
             CreemFixture.requests(creem),
             &match?({"POST", "/v1/subscriptions/sub_domains/cancel", _}, &1)
           )

    assert %Subscription{creem_extra_subscription_id: nil} = Billing.subscription(owner)
  end

  test "if the extra domains can't be cancelled the sync fails, so Creem retries it", %{
    creem: creem
  } do
    owner = with_extra_domains(creem)
    CreemFixture.refuse_cancel(creem, "sub_domains")
    Agent.update(creem, &put_in(&1, [:subscriptions, "sub_plan", "status"], "canceled"))

    assert {:error, _reason} = Billing.sync("sub_plan")
    assert %{"status" => "active"} = CreemFixture.subscription(creem, "sub_domains")
    assert %Subscription{creem_extra_subscription_id: "sub_domains"} = Billing.subscription(owner)
  end

  test "cancelling from Plan & billing answers with the updated summary", %{creem: creem} do
    owner = subscribed("pro_year", creem)

    response =
      build_conn()
      |> init_test_session(account_token: Phemera.Auth.issue_token("session", owner.id))
      |> put_req_header("origin", Phemera.Auth.origin())
      |> post("/auth/billing/cancel")

    assert %{"subscription" => %{"cancel_at_period_end" => true, "status" => "scheduled_cancel"}} =
             json_response(response, 200)
  end

  test "the portal is Creem's, for people who have bought before", %{creem: creem} do
    user = subscribed("pro_month", creem)

    assert {:ok, "https://creem.io/my-orders/login/cust_owner"} = Billing.portal(user)
    assert {:error, :no_billing} = Billing.portal(Repo.insert!(%User{name: "New"}))
  end

  test "deleting an account ends both subscriptions now, then the account", %{creem: creem} do
    owner = with_extra_domains(creem)

    assert {:ok, _user} = Phemera.Auth.delete_user(owner)

    assert %{"status" => "canceled"} = CreemFixture.subscription(creem, "sub_plan")
    assert %{"status" => "canceled"} = CreemFixture.subscription(creem, "sub_domains")

    assert {"POST", "/v1/subscriptions/sub_plan/cancel", %{"mode" => "immediate"}} in CreemFixture.requests(
             creem
           )

    assert Repo.get(User, owner.id) == nil
  end

  test "if Creem won't cancel, the account isn't deleted and can try again", %{creem: creem} do
    owner = with_extra_domains(creem)
    CreemFixture.refuse_cancel(creem, "sub_domains")

    response =
      build_conn()
      |> init_test_session(account_token: Phemera.Auth.issue_token("session", owner.id))
      |> put_req_header("origin", Phemera.Auth.origin())
      |> delete("/auth/account")

    assert %{"error" => "We couldn't cancel your subscription" <> _rest} =
             json_response(response, 503)

    assert %User{} = Repo.get(User, owner.id)
    assert %Subscription{creem_extra_subscription_id: "sub_domains"} = Billing.subscription(owner)
  end

  test "subscriptions Creem already ended or no longer has don't block deletion", %{creem: creem} do
    owner = with_extra_domains(creem)
    Agent.update(creem, &put_in(&1, [:subscriptions, "sub_plan", "status"], "canceled"))

    Agent.update(
      creem,
      &update_in(&1, [:subscriptions], fn subs -> Map.delete(subs, "sub_domains") end)
    )

    assert {:ok, _user} = Phemera.Auth.delete_user(owner)

    refute Enum.any?(
             CreemFixture.requests(creem),
             &match?({"POST", "/v1/subscriptions/" <> _, _}, &1)
           )
  end

  test "a refused key comes back as Creem's message", %{creem: creem} do
    user = subscribed("pro_month", creem)
    config = Application.get_env(:phemera, :creem)
    Application.put_env(:phemera, :creem, %{config | api_key: "creem_test_revoked"})

    assert {:error, {:creem, "Unauthorized"}} = Billing.checkout(user, "team", "month")
  end

  defp with_extra_domains(creem) do
    owner = subscribed("multi_team_month", creem)

    CreemFixture.put_subscription(creem,
      id: "sub_domains",
      key: "extra_domain_month",
      customer: "cust_owner",
      units: 2
    )

    {:ok, _row} = Billing.sync("sub_domains")
    Repo.reload!(owner)
  end

  defp subscribed(key, creem) do
    user = Repo.insert!(%User{name: "Owner", creem_customer_id: "cust_owner"})
    CreemFixture.put_subscription(creem, id: "sub_plan", key: key, customer: "cust_owner")
    {:ok, _row} = Billing.sync("sub_plan")
    Repo.reload!(user)
  end
end
