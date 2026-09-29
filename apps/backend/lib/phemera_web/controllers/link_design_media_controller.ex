defmodule PhemeraWeb.LinkDesignMediaController do
  @moduledoc """
  Serves link page images when nothing in front of the backend does. Deployed
  and `alchemy dev` setups never reach this: the Api Worker streams
  `/media/link-designs/*` from the files bucket itself. It is here for a
  backend run on its own, which keeps images in local storage.
  """
  use PhemeraWeb, :controller

  alias Phemera.LinkDesigns
  alias Phemera.ObjectStore

  def show(conn, %{"path" => parts}) do
    key = Enum.join(parts, "/")

    with true <- LinkDesigns.media_key?(key),
         {:ok, conn} <- serve(conn, key) do
      conn
    else
      _missing -> ControllerHelpers.error(conn, :not_found, "not found")
    end
  end

  defp serve(conn, key) do
    case ObjectStore.r2_config() do
      {:ok, _config} ->
        {:ok, redirect(conn, external: ObjectStore.presign_get(key))}

      :local ->
        with {:ok, path} <- ObjectStore.local_file(key, ["link-designs"]),
             {:ok, data} <- File.read(path),
             {:ok, type} <- LinkDesigns.sniff_type(data) do
          {:ok,
           conn
           |> put_resp_header("content-type", type)
           |> put_resp_header("cache-control", "public, max-age=31536000, immutable")
           |> put_resp_header("content-security-policy", "default-src 'none'; sandbox")
           |> send_resp(200, data)}
        end
    end
  end
end
