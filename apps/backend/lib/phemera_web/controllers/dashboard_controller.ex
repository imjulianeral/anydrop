defmodule PhemeraWeb.DashboardController do
  use PhemeraWeb, :controller

  alias Phemera.Auth
  alias Phemera.Dashboard
  alias Phemera.Plans
  alias PhemeraWeb.Plugs.AccountDevice

  plug AccountDevice, required: true

  def show(conn, params) do
    user =
      case Auth.session(get_session(conn, :account_token)) do
        {user, _authenticated_at} -> user
        nil -> nil
      end

    device = conn.assigns.current_device
    scope = if user, do: Plans.scope(user), else: Plans.for_device(device)

    case Plans.check_feature(scope, :dashboard) do
      :ok -> json(conn, Dashboard.build(device, user, params))
      {:error, reason} -> ControllerHelpers.plan_limit(conn, reason)
    end
  end
end
