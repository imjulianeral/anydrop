defmodule PhemeraWeb.ControllerHelpers do
  @moduledoc false

  import Plug.Conn
  import Phoenix.Controller, only: [json: 2]

  alias Phemera.Errors

  @spec changeset_error(Plug.Conn.t(), Ecto.Changeset.t()) :: Plug.Conn.t()
  def changeset_error(conn, changeset) do
    conn
    |> put_status(:unprocessable_entity)
    |> json(%{error: Errors.message(changeset)})
  end

  @doc """
  Answers a request the caller's plan doesn't cover. `code`, `feature` and
  `plan` let the app show which plan to choose rather than a bare error.
  """
  @spec plan_limit(Plug.Conn.t(), term()) :: Plug.Conn.t()
  def plan_limit(conn, {:feature, feature, plan} = reason) do
    conn
    |> put_status(:payment_required)
    |> json(%{
      error: Phemera.Plans.limit_message(reason),
      code: "plan_required",
      feature: feature,
      plan: plan
    })
  end

  def plan_limit(conn, reason) do
    conn |> put_status(:payment_required) |> json(%{error: Phemera.Plans.limit_message(reason)})
  end

  @spec error(Plug.Conn.t(), Plug.Conn.status(), String.t()) :: Plug.Conn.t()
  def error(conn, status, message) do
    conn |> put_status(status) |> json(%{error: message})
  end
end
