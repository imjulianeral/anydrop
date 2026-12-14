defmodule PhemeraWeb.Internal.BillingController do
  @moduledoc """
  Creem events, after the Api Worker has verified their signature
  (infra/billing.ts). Only IDs travel: the subscription, a paid one's
  transaction, and who checked out. `Billing.sync/2` reads the rest from
  Creem.
  """
  use PhemeraWeb, :controller

  require Logger

  alias Phemera.Billing
  alias PhemeraWeb.Plugs.AuthenticateDevice

  @ignored [:unknown_customer, :unknown_product, :no_plan]

  def creem(conn, %{"subscription" => id} = params) when is_binary(id) and id != "" do
    if authorized?(conn) do
      opts = [user_id: string(params["user_id"]), transaction: string(params["transaction"])]

      case Billing.sync(id, opts) do
        {:ok, _subscription} ->
          json(conn, %{ok: true})

        {:error, reason} when reason in @ignored ->
          json(conn, %{ok: true, ignored: reason})

        {:error, reason} ->
          Logger.warning("Creem sync of #{id} failed: #{inspect(reason)}")
          ControllerHelpers.error(conn, :service_unavailable, "sync failed")
      end
    else
      ControllerHelpers.error(conn, :unauthorized, "unauthorized")
    end
  end

  def creem(conn, _params),
    do: ControllerHelpers.error(conn, :bad_request, "subscription required")

  defp string(value) when is_binary(value) and value != "", do: value
  defp string(_value), do: nil

  defp authorized?(conn) do
    case Application.get_env(:phemera, :billing_secret) do
      secret when is_binary(secret) and secret != "" ->
        token = AuthenticateDevice.bearer_token(conn) || ""
        byte_size(token) == byte_size(secret) and :crypto.hash_equals(token, secret)

      _unset ->
        false
    end
  end
end
