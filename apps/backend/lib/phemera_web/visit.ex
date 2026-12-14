defmodule PhemeraWeb.Visit do
  @moduledoc """
  Reads a short link open off the request. Cloudflare supplies the address and
  country. The referrer comes from the `Referer` header when the visitor hits
  `/s/:code` directly, or from the `ref` param the web app forwards, since its
  own API calls would otherwise always name the app as the referrer.
  """

  import Plug.Conn, only: [get_req_header: 2]

  alias Phemera.Audience.Visit

  @spec from_conn(Plug.Conn.t(), map(), keyword()) :: Visit.t()
  def from_conn(conn, params, opts \\ []) do
    referrer =
      if Keyword.get(opts, :referrer, :header) == :header,
        do: header(conn, "referer"),
        else: string(params["ref"])

    %Visit{
      ip: Phemera.Rooms.connecting_ip(conn),
      user_agent: header(conn, "user-agent") || "",
      referrer: referrer,
      country: header(conn, "cf-ipcountry"),
      utm_source: string(params["utm_source"]),
      utm_campaign: string(params["utm_campaign"])
    }
  end

  defp header(conn, name) do
    case get_req_header(conn, name) do
      [value | _rest] -> value
      [] -> nil
    end
  end

  defp string(value) when is_binary(value) and value != "", do: value
  defp string(_value), do: nil
end
