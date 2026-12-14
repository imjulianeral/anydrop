defmodule PhemeraWeb.BillingController do
  use PhemeraWeb, :controller

  alias Phemera.Billing
  alias PhemeraWeb.Plugs.RequireAccount

  plug RequireAccount

  def show(conn, _params), do: json(conn, Billing.summary(conn.assigns.current_user))

  @doc "Starts Checkout, or changes the plan in place when there's a subscription."
  def checkout(conn, params) do
    user = conn.assigns.current_user

    case Billing.checkout(user, params["plan"], params["interval"]) do
      {:ok, url} -> json(conn, %{url: url, billing: Billing.summary(Phemera.Repo.reload!(user))})
      {:error, reason} -> error(conn, reason)
    end
  end

  def portal(conn, _params) do
    case Billing.portal(conn.assigns.current_user) do
      {:ok, url} -> json(conn, %{url: url})
      {:error, reason} -> error(conn, reason)
    end
  end

  @doc "Cancels at the end of the paid period; the plan stays until then."
  def cancel(conn, _params) do
    user = conn.assigns.current_user

    case Billing.cancel(user) do
      :ok -> json(conn, Billing.summary(Phemera.Repo.reload!(user)))
      {:error, reason} -> error(conn, reason)
    end
  end

  @doc "Buying the first extra domains goes through checkout (`url`); later changes don't."
  def extra_domains(conn, params) do
    user = conn.assigns.current_user

    case Billing.set_extra_domains(user, params["count"]) do
      {:ok, url} -> json(conn, %{url: url, billing: Billing.summary(Phemera.Repo.reload!(user))})
      {:error, reason} -> error(conn, reason)
    end
  end

  defp error(conn, reason) do
    {status, message} = message(reason)
    ControllerHelpers.error(conn, status, message)
  end

  defp message(:invalid_plan), do: {:unprocessable_entity, "Choose Pro, Team or Multi Team."}

  defp message(:invalid_interval),
    do: {:unprocessable_entity, "Choose monthly or yearly billing."}

  defp message(:invalid_count),
    do: {:unprocessable_entity, "Enter a number of domains from 0 up."}

  defp message(:enterprise),
    do: {:conflict, "Your account is on an enterprise contract. Contact us to change it."}

  defp message(:team_member),
    do: {:conflict, "You're on a team, so you use its plan. Only the team owner can change it."}

  defp message({:too_many_members, seats}),
    do: {:conflict, "That plan has #{seats(seats)}. Remove members or invitations first."}

  defp message({:too_many_domains, allowed}),
    do: {:conflict, "That covers #{domains(allowed)}. Remove domains first."}

  defp message(:no_subscription), do: {:conflict, "Subscribe to Multi Team to add domains."}

  defp message(:nothing_to_cancel), do: {:conflict, "You don't have a paid plan to cancel."}

  defp message(:no_extra_domains),
    do: {:conflict, "Extra domains are part of Multi Team."}

  defp message(:no_billing), do: {:not_found, "You don't have billing details yet."}

  defp message({:creem, message}), do: {:bad_gateway, "Creem: #{message}"}

  defp message(:billing_unavailable),
    do: {:service_unavailable, "Billing is unavailable right now. Try again in a moment."}

  defp seats(1), do: "1 seat"
  defp seats(count), do: "#{count} seats"
  defp domains(0), do: "no custom domains"
  defp domains(1), do: "1 domain"
  defp domains(count), do: "#{count} domains"
end
