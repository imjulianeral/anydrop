defmodule Phemera.CreemFixture do
  @moduledoc """
  Creem's API, served from memory on a local port, for tests that run billing
  against "Creem" instead of local mode. It answers the calls
  `Phemera.Billing.Creem` makes, checks the API key, and keeps every request
  so tests can see what billing asked for.

      setup do: Phemera.CreemFixture.start()
  """

  import Plug.Conn

  @behaviour Plug

  @key "creem_test_backend"

  @doc """
  The product IDs infra/billing.ts would provision, keyed `<plan>_<interval>`.
  """
  def products do
    for plan <- ~w(pro team multi_team extra_domain), interval <- ~w(month year), into: %{} do
      {"#{plan}_#{interval}", "prod_#{plan}_#{interval}"}
    end
  end

  @doc """
  Starts the API and points billing at it until the test ends. Returns the
  state agent as `creem`.
  """
  def start do
    {:ok, creem} =
      Agent.start_link(fn ->
        %{subscriptions: %{}, transactions: %{}, requests: [], next: 1, refused: MapSet.new()}
      end)

    server =
      ExUnit.Callbacks.start_supervised!(
        {Bandit, plug: {__MODULE__, creem}, port: 0, ip: :loopback}
      )

    {:ok, {_ip, port}} = ThousandIsland.listener_info(server)

    previous = Application.get_env(:phemera, :creem)

    Application.put_env(:phemera, :creem, %{
      api_key: @key,
      api_url: "http://127.0.0.1:#{port}",
      products: products()
    })

    ExUnit.Callbacks.on_exit(fn ->
      if previous,
        do: Application.put_env(:phemera, :creem, previous),
        else: Application.delete_env(:phemera, :creem)
    end)

    %{creem: creem}
  end

  @doc "A subscription as Creem returns it, stored so the API can serve it."
  def put_subscription(creem, attrs) do
    id = attrs[:id] || "sub_#{System.unique_integer([:positive])}"
    product = Map.fetch!(products(), attrs[:key] || "pro_month")

    subscription = %{
      "id" => id,
      "object" => "subscription",
      "status" => attrs[:status] || "active",
      "product" => product,
      "customer" => %{"id" => attrs[:customer] || "cust_1", "object" => "customer"},
      "items" => [
        %{
          "id" => "sitem_#{id}",
          "object" => "subscription_item",
          "product_id" => product,
          "units" => attrs[:units] || 1
        }
      ],
      "current_period_end_date" => attrs[:period_end] || "2027-04-01T00:00:00.000Z",
      "metadata" => attrs[:metadata] || %{}
    }

    Agent.update(creem, &put_in(&1, [:subscriptions, id], subscription))
    subscription
  end

  def put_transaction(creem, transaction),
    do: Agent.update(creem, &put_in(&1, [:transactions, transaction["id"]], transaction))

  @doc "Makes Creem answer 500 to cancelling this subscription."
  def refuse_cancel(creem, id),
    do: Agent.update(creem, &%{&1 | refused: MapSet.put(&1.refused, id)})

  def subscription(creem, id), do: Agent.get(creem, &get_in(&1, [:subscriptions, id]))

  @doc "Requests in the order they came, as `{method, path, body}`."
  def requests(creem), do: creem |> Agent.get(& &1.requests) |> Enum.reverse()

  @doc "The JSON bodies of the checkouts billing opened."
  def checkouts(creem) do
    for {"POST", "/v1/checkouts", body} <- requests(creem), do: body
  end

  @impl true
  def init(creem), do: creem

  @impl true
  def call(conn, creem) do
    {:ok, raw, conn} = read_body(conn)
    body = if raw == "", do: nil, else: Jason.decode!(raw)
    Agent.update(creem, &%{&1 | requests: [{conn.method, conn.request_path, body} | &1.requests]})

    if get_req_header(conn, "x-api-key") == [@key] do
      conn = fetch_query_params(conn)
      route(conn, conn.method, conn.path_info, body, creem)
    else
      reply(conn, 401, %{"message" => "Unauthorized"})
    end
  end

  defp route(conn, "POST", ["v1", "checkouts"], body, creem) do
    id = "ch_#{next(creem)}"

    reply(conn, 200, %{
      "id" => id,
      "object" => "checkout",
      "status" => "pending",
      "product" => body["product_id"],
      "units" => body["units"] || 1,
      "metadata" => body["metadata"],
      "checkout_url" => "https://creem.io/test/checkout/#{id}"
    })
  end

  defp route(conn, "POST", ["v1", "customers", "billing"], %{"customer_id" => customer}, _creem),
    do:
      reply(conn, 200, %{"customer_portal_link" => "https://creem.io/my-orders/login/#{customer}"})

  defp route(conn, "GET", ["v1", "subscriptions"], _body, creem),
    do: found(conn, subscription(creem, conn.query_params["subscription_id"]))

  defp route(conn, "GET", ["v1", "transactions"], _body, creem),
    do:
      found(
        conn,
        Agent.get(creem, &get_in(&1, [:transactions, conn.query_params["transaction_id"]]))
      )

  defp route(
         conn,
         "POST",
         ["v1", "subscriptions", id, "upgrade"],
         %{"product_id" => product},
         creem
       ) do
    change(conn, creem, id, fn subscription ->
      %{
        subscription
        | "product" => product,
          "items" => Enum.map(subscription["items"], &%{&1 | "product_id" => product})
      }
    end)
  end

  defp route(conn, "POST", ["v1", "subscriptions", id, "cancel"], body, creem) do
    if MapSet.member?(Agent.get(creem, & &1.refused), id) do
      reply(conn, 500, %{"message" => "Internal server error"})
    else
      status = if body["mode"] == "scheduled", do: "scheduled_cancel", else: "canceled"
      change(conn, creem, id, &%{&1 | "status" => status})
    end
  end

  defp route(conn, "POST", ["v1", "subscriptions", id], %{"items" => changes}, creem) do
    change(conn, creem, id, fn subscription ->
      items =
        Enum.map(subscription["items"], fn item ->
          case Enum.find(changes, &(&1["id"] == item["id"])) do
            nil -> item
            change -> %{item | "units" => change["units"]}
          end
        end)

      %{subscription | "items" => items}
    end)
  end

  defp route(conn, _method, _path, _body, _creem),
    do: reply(conn, 404, %{"message" => "Not found"})

  defp change(conn, creem, id, update) do
    case subscription(creem, id) do
      nil ->
        reply(conn, 404, %{"message" => "Subscription not found"})

      subscription ->
        updated = update.(subscription)
        Agent.update(creem, &put_in(&1, [:subscriptions, id], updated))
        reply(conn, 200, updated)
    end
  end

  defp found(conn, nil), do: reply(conn, 404, %{"message" => "Not found"})
  defp found(conn, resource), do: reply(conn, 200, resource)

  defp next(creem), do: Agent.get_and_update(creem, &{&1.next, %{&1 | next: &1.next + 1}})

  defp reply(conn, status, body) do
    conn
    |> put_resp_content_type("application/json")
    |> send_resp(status, Jason.encode!(body))
  end
end
