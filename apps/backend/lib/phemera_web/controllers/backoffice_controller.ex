defmodule PhemeraWeb.BackofficeController do
  @moduledoc """
  The operators' backoffice (apps/backoffice). Read-only: these answer
  figures and the accounts list, and change nothing.
  """
  use PhemeraWeb, :controller

  alias Phemera.Backoffice

  plug PhemeraWeb.Plugs.RequireOperator

  @doc "Who is signed in, which only an operator gets an answer to."
  def operator(conn, _params) do
    user = conn.assigns.current_user
    json(conn, %{operator: %{id: user.id, name: user.name, email: user.email}})
  end

  def overview(conn, params), do: json(conn, Backoffice.overview(params))

  def users(conn, params), do: json(conn, Backoffice.users(params))
end
