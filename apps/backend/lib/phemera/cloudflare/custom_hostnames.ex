defmodule Phemera.Cloudflare.CustomHostnames do
  @moduledoc """
  A thin client for Cloudflare for SaaS custom hostnames on the website's zone.
  Teams point a CNAME at the zone's fallback origin; Cloudflare checks it over
  HTTP and issues the certificate on its own.

  The zone comes from `CLOUDFLARE_ZONE_ID`, or is looked up once by
  `CLOUDFLARE_ZONE_NAME`. Without a token and a zone (dev and test), it runs in
  local mode: hostnames are active as soon as they are created, the way
  `Phemera.ObjectStore` falls back to local files.
  """

  @api "https://api.cloudflare.com/client/v4"

  @type hostname :: %{
          id: String.t() | nil,
          status: String.t(),
          ssl_status: String.t() | nil,
          verification: map()
        }

  @spec create(String.t()) :: {:ok, hostname()} | {:error, term()}
  def create(hostname) do
    case config() do
      {:ok, config} ->
        body = %{hostname: hostname, ssl: %{method: "http", type: "dv"}}
        config |> request(:post, "", body) |> parse()

      :local ->
        {:ok, %{id: nil, status: "active", ssl_status: "active", verification: %{}}}
    end
  end

  @spec fetch(String.t() | nil) :: {:ok, hostname()} | {:error, term()}
  def fetch(nil), do: {:ok, %{id: nil, status: "active", ssl_status: "active", verification: %{}}}

  def fetch(id) do
    case config() do
      {:ok, config} -> config |> request(:get, "/" <> URI.encode(id), nil) |> parse()
      :local -> fetch(nil)
    end
  end

  @doc "Deletes the hostname. One Cloudflare already forgot counts as deleted."
  @spec delete(String.t() | nil) :: :ok | {:error, term()}
  def delete(nil), do: :ok

  def delete(id) do
    case config() do
      {:ok, config} ->
        case request(config, :delete, "/" <> URI.encode(id), nil) do
          {:ok, status, _body} when status in 200..299 or status == 404 -> :ok
          {:ok, status, body} -> {:error, {:status, status, errors(body)}}
          {:error, reason} -> {:error, reason}
        end

      :local ->
        :ok
    end
  end

  @doc "Whether hostnames are real Cloudflare ones, rather than local stand-ins."
  @spec local?() :: boolean()
  def local?, do: config() == :local

  @doc "The hostname teams point their CNAME at."
  @spec target() :: String.t()
  def target, do: Application.get_env(:phemera, :cloudflare, %{})[:target] || "cname.phemera.link"

  @doc false
  @spec from_result(map()) :: hostname()
  def from_result(result) do
    ssl = result["ssl"] || %{}

    errors =
      List.wrap(result["verification_errors"]) ++
        Enum.map(List.wrap(ssl["validation_errors"]), &(&1["message"] || inspect(&1)))

    verification =
      %{"errors" => Enum.filter(errors, &is_binary/1)}
      |> put_txt(result["ownership_verification"])

    %{
      id: result["id"],
      status: result["status"] || "pending",
      ssl_status: ssl["status"],
      verification: verification
    }
  end

  defp put_txt(verification, %{"type" => "txt", "name" => name, "value" => value}),
    do: Map.put(verification, "txt", %{"name" => name, "value" => value})

  defp put_txt(verification, _other), do: verification

  defp parse({:ok, status, %{"result" => %{} = result}}) when status in 200..299,
    do: {:ok, from_result(result)}

  defp parse({:ok, 404, _body}), do: {:error, :not_found}
  defp parse({:ok, status, body}), do: {:error, {:status, status, errors(body)}}
  defp parse({:error, reason}), do: {:error, reason}

  defp errors(%{"errors" => errors}) when is_list(errors),
    do: Enum.map(errors, &(&1["message"] || inspect(&1)))

  defp errors(_body), do: []

  defp request(config, method, path, body) do
    with {:ok, zone_id} <- zone_id(config) do
      call(config, method, "/zones/#{zone_id}/custom_hostnames#{path}", body)
    end
  end

  defp zone_id(%{zone_id: zone_id}) when is_binary(zone_id) and zone_id != "", do: {:ok, zone_id}

  defp zone_id(%{zone_name: name} = config) do
    key = {__MODULE__, :zone_id, name}

    case :persistent_term.get(key, nil) do
      nil ->
        case call(config, :get, "/zones?name=" <> URI.encode_www_form(name), nil) do
          {:ok, 200, %{"result" => [%{"id" => zone_id} | _rest]}} ->
            :persistent_term.put(key, zone_id)
            {:ok, zone_id}

          {:ok, status, body} ->
            {:error, {:zone_lookup, status, errors(body)}}

          {:error, reason} ->
            {:error, reason}
        end

      zone_id ->
        {:ok, zone_id}
    end
  end

  defp call(config, method, path, body) do
    url = String.to_charlist(@api <> path)
    headers = [{~c"authorization", String.to_charlist("Bearer " <> config.api_token)}]

    request =
      if body,
        do: {url, headers, ~c"application/json", Jason.encode!(body)},
        else: {url, headers}

    options = [
      connect_timeout: 5_000,
      timeout: 15_000,
      ssl: [
        verify: :verify_peer,
        cacerts: :public_key.cacerts_get(),
        customize_hostname_check: [
          match_fun: :public_key.pkix_verify_hostname_match_fun(:https)
        ]
      ]
    ]

    case :httpc.request(method, request, options, body_format: :binary) do
      {:ok, {{_version, status, _reason}, _headers, response}} ->
        {:ok, status, decode(response)}

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp decode(""), do: %{}

  defp decode(body) do
    case Jason.decode(body) do
      {:ok, decoded} -> decoded
      {:error, _reason} -> %{}
    end
  end

  defp config do
    config = Application.get_env(:phemera, :cloudflare, %{})

    if present?(config[:api_token]) and
         (present?(config[:zone_id]) or present?(config[:zone_name])),
       do:
         {:ok,
          %{
            api_token: config[:api_token],
            zone_id: config[:zone_id],
            zone_name: config[:zone_name]
          }},
       else: :local
  end

  defp present?(value), do: is_binary(value) and value != ""
end
