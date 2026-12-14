defmodule PhemeraWeb.Api.V1.LocalBlobController do
  @moduledoc """
  File storage for a backend without R2 (standalone development and tests).
  The URLs come from `Phemera.ObjectStore.presign_put/2` and `presign_get/2`
  and carry a signed grant for one key and method, the way R2's presigned URLs
  carry a signature. With R2 configured these routes don't exist.
  """
  use PhemeraWeb, :controller

  alias Phemera.ObjectStore

  plug :local_storage_only

  def show(conn, params) do
    key = key_from(params["key"])

    with {:ok, _claims} <- ObjectStore.verify_local_grant(key, "GET", params["grant"]),
         {:ok, path} <- ObjectStore.local_file(key) do
      filename = path |> Path.basename() |> String.replace(~r/["\\]/u, "_")

      conn
      |> put_resp_content_type("application/octet-stream", nil)
      |> put_resp_header("content-disposition", ~s(attachment; filename="#{filename}"))
      |> put_resp_header("content-security-policy", "default-src 'none'; sandbox")
      |> send_file(200, path)
    else
      {:error, _reason} -> send_resp(conn, 404, "")
    end
  end

  def update(conn, %{"key" => key_parts} = params) do
    key = key_from(key_parts)

    with {:ok, %{bytes: max_bytes}} <- ObjectStore.verify_local_grant(key, "PUT", params["grant"]),
         {:ok, next_conn} <- ObjectStore.write_local(key, conn, max_bytes) do
      send_resp(next_conn, 201, "")
    else
      {:error, :too_large} -> send_resp(conn, 413, "")
      {:error, reason} when reason in [:invalid_grant, :invalid_key] -> send_resp(conn, 404, "")
      {:error, _reason} -> send_resp(conn, 500, "")
    end
  end

  defp local_storage_only(conn, _options) do
    case ObjectStore.r2_config() do
      :local -> conn
      {:ok, _config} -> conn |> send_resp(404, "") |> halt()
    end
  end

  defp key_from(parts) when is_list(parts), do: Enum.join(parts, "/")
  defp key_from(key) when is_binary(key), do: key
  defp key_from(_key), do: ""
end
