defmodule PhemeraWeb.LinkDesignController do
  use PhemeraWeb, :controller

  alias Phemera.LinkDesigns
  alias PhemeraWeb.Plugs.RequireAccount

  plug RequireAccount

  def show(conn, _params) do
    {access, design} = LinkDesigns.for_user(conn.assigns.current_user)
    respond(conn, design, access)
  end

  def update(conn, params),
    do: written(conn, LinkDesigns.update(conn.assigns.current_user, params))

  def delete(conn, _params), do: written(conn, LinkDesigns.reset(conn.assigns.current_user))

  def put_image(conn, %{"slot" => slot}) do
    with {:ok, slot} <- slot(slot),
         {:ok, data, conn} <- read_image(conn, LinkDesigns.max_bytes(slot)) do
      written(conn, LinkDesigns.put_image(conn.assigns.current_user, slot, data))
    else
      {:error, reason} -> error(conn, reason)
      {:error, reason, conn} -> error(conn, reason)
    end
  end

  def delete_image(conn, %{"slot" => slot}) do
    case slot(slot) do
      {:ok, slot} -> written(conn, LinkDesigns.remove_image(conn.assigns.current_user, slot))
      {:error, reason} -> error(conn, reason)
    end
  end

  # Only the team owner's writes succeed.
  defp written(conn, {:ok, design}), do: respond(conn, design, :owner)
  defp written(conn, {:error, reason}), do: error(conn, reason)

  defp respond(conn, design, access) do
    json(conn, %{
      design: LinkDesigns.json(design),
      access: access,
      limits: LinkDesigns.limits()
    })
  end

  defp slot("logo"), do: {:ok, :logo}
  defp slot("background_image"), do: {:ok, :background_image}
  defp slot(_slot), do: {:error, :not_found}

  # The body is the raw image. Reading one byte past the limit tells a file
  # that is exactly the limit apart from one that is larger.
  defp read_image(conn, max) do
    case read_body(conn, length: max + 1, read_length: max + 1, read_timeout: 30_000) do
      {:ok, data, conn} when byte_size(data) <= max -> {:ok, data, conn}
      {:ok, _data, conn} -> {:error, :image_too_large, conn}
      {:more, _data, conn} -> {:error, :image_too_large, conn}
      {:error, _reason} -> {:error, :unreadable_image, conn}
    end
  end

  defp error(conn, reason) do
    {status, message} = message(reason)
    ControllerHelpers.error(conn, status, message)
  end

  defp message(:not_found), do: {:not_found, "Not found."}

  defp message(:not_owner),
    do: {:forbidden, "Only the team owner can change the link page."}

  defp message(:no_team),
    do: {:forbidden, "Custom link pages are part of teams on the enterprise plan."}

  defp message(:invalid_title),
    do: {:unprocessable_entity, "Enter a title up to 60 characters, or leave it empty."}

  defp message(:invalid_background), do: {:unprocessable_entity, "Choose one of the backgrounds."}

  defp message(:missing_background_image),
    do: {:unprocessable_entity, "Upload a background image first."}

  defp message(:invalid_color), do: {:unprocessable_entity, "Choose a color like #47a6ff."}
  defp message(:empty_image), do: {:unprocessable_entity, "That file is empty."}

  defp message(:image_too_large),
    do:
      {:request_entity_too_large,
       "That image is too large. Logos can be up to 512 KB and backgrounds up to 2 MB."}

  defp message(:unsupported_image),
    do: {:unsupported_media_type, "Use a PNG, JPEG, WebP or GIF image."}

  defp message(:unreadable_image), do: {:bad_request, "The upload didn't finish. Try again."}
end
