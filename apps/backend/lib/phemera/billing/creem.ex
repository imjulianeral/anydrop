defmodule Phemera.Billing.Creem do
  @moduledoc """
  The few Creem API calls billing needs (https://docs.creem.io/api-reference).
  The products are provisioned by Alchemy (infra/billing.ts), which passes
  their IDs in `CREEM_PRODUCTS`, keyed `<plan>_<interval>`.

  Creem is the merchant of record: it collects tax, hosts checkout and the
  customer portal, and owns the subscription. A Creem subscription holds a
  single product, so a Multi Team plan's extra domains are a second
  subscription to the `extra_domain_<interval>` product, one unit a domain.

  Without an API key (dev and tests) billing runs in local mode: checkout
  grants the plan straight away and nothing reaches Creem.
  """

  @live_api "https://api.creem.io"
  @test_api "https://test-api.creem.io"
  @update_behavior "proration-charge-immediately"

  @spec local?() :: boolean()
  def local?, do: not present?(config()[:api_key])

  @doc "The product ID for a key such as `team_year`, or nil."
  @spec product_id(String.t()) :: String.t() | nil
  def product_id(key), do: Map.get(products(), key)

  @doc "The key (`team_year`) for a product ID, or nil."
  @spec product_key(String.t() | nil) :: String.t() | nil
  def product_key(nil), do: nil

  def product_key(id) do
    Enum.find_value(products(), fn {key, product_id} -> if product_id == id, do: key end)
  end

  @doc """
  Which API a key belongs to. Test keys start with `creem_test_`; an explicit
  URL (`CREEM_API_URL`) wins.
  """
  @spec api_url(String.t() | nil, String.t() | nil) :: String.t()
  def api_url(key, override \\ nil)
  def api_url(_key, override) when is_binary(override) and override != "", do: override
  def api_url("creem_test_" <> _rest, _override), do: @test_api
  def api_url(_key, _override), do: @live_api

  @spec create_checkout(map()) :: {:ok, map()} | {:error, term()}
  def create_checkout(params), do: request(:post, "/v1/checkouts", params)

  @doc "A sign-in link to Creem's customer portal."
  @spec portal_link(String.t()) :: {:ok, String.t()} | {:error, term()}
  def portal_link(customer_id) do
    with {:ok, %{"customer_portal_link" => link}} <-
           request(:post, "/v1/customers/billing", %{customer_id: customer_id}) do
      {:ok, link}
    end
  end

  @spec get_subscription(String.t()) :: {:ok, map()} | {:error, term()}
  def get_subscription(id),
    do: request(:get, "/v1/subscriptions?" <> URI.encode_query(subscription_id: id), nil)

  @doc "Moves the subscription to another product now, charging the difference."
  @spec upgrade_subscription(String.t(), String.t()) :: {:ok, map()} | {:error, term()}
  def upgrade_subscription(id, product_id) do
    request(:post, "/v1/subscriptions/" <> encode(id) <> "/upgrade", %{
      product_id: product_id,
      update_behavior: @update_behavior
    })
  end

  @doc "Sets the units of one of the subscription's items."
  @spec set_units(String.t(), String.t(), pos_integer()) :: {:ok, map()} | {:error, term()}
  def set_units(id, item_id, units) do
    request(:post, "/v1/subscriptions/" <> encode(id), %{
      items: [%{id: item_id, units: units}],
      update_behavior: @update_behavior
    })
  end

  @doc """
  Cancels now (`immediate`), or at the end of the period (`scheduled`).
  Ending now refunds nothing.
  """
  @spec cancel_subscription(String.t(), String.t()) :: {:ok, map()} | {:error, term()}
  def cancel_subscription(id, mode \\ "immediate"),
    do: request(:post, "/v1/subscriptions/" <> encode(id) <> "/cancel", %{mode: mode})

  @spec get_transaction(String.t()) :: {:ok, map()} | {:error, term()}
  def get_transaction(id),
    do: request(:get, "/v1/transactions?" <> URI.encode_query(transaction_id: id), nil)

  defp encode(id), do: URI.encode_www_form(id)

  defp request(method, path, body) do
    case config()[:api_key] do
      key when is_binary(key) and key != "" -> call(key, method, path, body)
      _missing -> {:error, :creem_not_configured}
    end
  end

  defp call(key, method, path, body) do
    url = String.to_charlist(api_url(key, config()[:api_url]) <> path)

    headers = [
      {~c"x-api-key", String.to_charlist(key)},
      {~c"accept", ~c"application/json"}
    ]

    request =
      if method == :get,
        do: {url, headers},
        else: {url, headers, ~c"application/json", Jason.encode!(body || %{})}

    case :httpc.request(method, request, http_options(url), body_format: :binary) do
      {:ok, {{_version, status, _reason}, _headers, response}} when status in 200..299 ->
        Jason.decode(response)

      {:ok, {{_version, status, _reason}, _headers, response}} ->
        {:error, {:creem, status, error_message(status, response)}}

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp http_options(url) do
    base = [connect_timeout: 5_000, timeout: 20_000]

    if List.starts_with?(url, ~c"https:") do
      ssl = [
        verify: :verify_peer,
        cacerts: :public_key.cacerts_get(),
        customize_hostname_check: [match_fun: :public_key.pkix_verify_hostname_match_fun(:https)]
      ]

      [{:ssl, ssl} | base]
    else
      base
    end
  end

  defp error_message(status, body) do
    case Jason.decode(body) do
      {:ok, %{"message" => message}} when is_binary(message) -> message
      {:ok, %{"message" => [_first | _rest] = messages}} -> Enum.join(messages, "; ")
      _other -> "HTTP #{status}"
    end
  end

  defp products, do: config()[:products] || %{}

  defp config, do: Application.get_env(:phemera, :creem, %{})

  defp present?(value), do: is_binary(value) and value != ""
end
