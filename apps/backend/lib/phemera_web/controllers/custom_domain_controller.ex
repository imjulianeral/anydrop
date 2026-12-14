defmodule PhemeraWeb.CustomDomainController do
  use PhemeraWeb, :controller

  alias Phemera.CustomDomains
  alias PhemeraWeb.Plugs.RequireAccount

  plug RequireAccount

  def show(conn, _params), do: respond(conn)

  def create(conn, params),
    do: written(conn, CustomDomains.connect(conn.assigns.current_user, params["hostname"]))

  def primary(conn, %{"hostname" => hostname}),
    do: written(conn, CustomDomains.make_primary(conn.assigns.current_user, hostname))

  def delete(conn, %{"hostname" => hostname}),
    do: written(conn, CustomDomains.remove(conn.assigns.current_user, hostname))

  defp written(conn, {:ok, _domain}), do: respond(conn)
  defp written(conn, {:error, reason}), do: error(conn, reason)

  defp respond(conn) do
    {access, domains, allowed} = CustomDomains.for_user(conn.assigns.current_user)

    json(conn, %{
      domains: Enum.map(domains, &CustomDomains.json/1),
      allowed: allowed,
      access: access,
      setup: CustomDomains.setup()
    })
  end

  defp error(conn, reason) do
    {status, message} = message(reason)
    ControllerHelpers.error(conn, status, message)
  end

  defp message(:not_found), do: {:not_found, "That domain isn't connected to your team."}

  defp message(:not_owner),
    do: {:forbidden, "Only the team owner can change custom domains."}

  defp message(:no_team),
    do: {:forbidden, "Custom domains are part of the Team and Multi Team plans."}

  defp message(:plan_required),
    do: {:payment_required, "Custom domains are part of the Team and Multi Team plans."}

  defp message({:limit_reached, 1}),
    do: {:payment_required, "Your plan includes 1 domain. Multi Team includes 10."}

  defp message({:limit_reached, allowed}),
    do:
      {:payment_required,
       "Your plan covers #{allowed} domains. Add more from Plan & billing, or remove one first."}

  defp message(:invalid_hostname),
    do: {:unprocessable_entity, "Enter a hostname like links.acme.com."}

  defp message(:reserved_hostname),
    do: {:unprocessable_entity, "That hostname can't be used. Use one on your own domain."}

  defp message(:apex_domain),
    do:
      {:unprocessable_entity,
       "Use a subdomain like links.acme.com. Root domains can't point a CNAME at Phemera."}

  defp message(:hostname_taken),
    do: {:conflict, "Another team already uses that hostname."}

  defp message(:busy), do: {:conflict, "Another change is in progress. Try again."}

  defp message({:rejected, reason}),
    do: {:unprocessable_entity, "Cloudflare refused that hostname: #{reason}"}

  defp message(:cloudflare_unavailable),
    do: {:service_unavailable, "Couldn't reach Cloudflare. Try again in a moment."}
end
