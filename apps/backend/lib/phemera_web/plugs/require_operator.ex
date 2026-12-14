defmodule PhemeraWeb.Plugs.RequireOperator do
  @moduledoc """
  Lets only operators through to the backoffice: 401 without a session, 403
  for an account that isn't one. Operators are named from a release shell
  (`Phemera.Release.set_operator/2`).
  """
  @behaviour Plug

  import Plug.Conn
  import Phoenix.Controller, only: [json: 2]

  alias Phemera.Auth
  alias Phemera.Auth.User

  @impl true
  def init(options), do: options

  @impl true
  def call(conn, _options) do
    case Auth.session(get_session(conn, :account_token)) do
      {%User{operator: true} = user, _authenticated_at} ->
        assign(conn, :current_user, user)

      {%User{}, _authenticated_at} ->
        conn
        |> put_status(:forbidden)
        |> json(%{error: "This account can't open the backoffice.", code: "operator_required"})
        |> halt()

      nil ->
        conn
        |> put_status(:unauthorized)
        |> json(%{error: "Sign in first.", code: "unauthenticated"})
        |> halt()
    end
  end
end
