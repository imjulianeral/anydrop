defmodule PhemeraWeb.Api.V1.ShortLinkController do
  use PhemeraWeb, :controller

  alias Phemera.CustomDomains
  alias Phemera.LinkDesigns
  alias Phemera.ObjectStore
  alias Phemera.Sharing

  @metadata_range_bytes 8192

  def index(conn, _params) do
    device = conn.assigns.current_device

    links =
      device
      |> Sharing.list_short_links()
      |> Enum.map(&Sharing.short_link_json/1)

    json(conn, %{short_links: links, events: Sharing.list_events(device)})
  end

  def create(conn, params) do
    target_url = params |> Map.get("url", "") |> to_string()

    case Sharing.create_short_link(conn.assigns.current_device, target_url, params) do
      {:ok, link} ->
        conn |> put_status(:created) |> json(%{short_link: Sharing.short_link_json(link)})

      {:error, %Ecto.Changeset{} = changeset} ->
        ControllerHelpers.changeset_error(conn, changeset)

      {:error, :code_allocation_failed} ->
        ControllerHelpers.error(conn, :service_unavailable, "could not allocate short code")

      {:error, {:plan_limit, reason}} ->
        ControllerHelpers.plan_limit(conn, reason)
    end
  end

  def delete(conn, %{"id" => code}) do
    case Sharing.delete_short_link(conn.assigns.current_device, code) do
      :ok -> send_resp(conn, :no_content, "")
      {:error, :not_found} -> ControllerHelpers.error(conn, :not_found, "not found")
    end
  end

  def stats(conn, %{"id" => code}) do
    device = conn.assigns.current_device

    case Sharing.get_live_short_link(code) do
      %{device_id: device_id} = link when device_id == device.id ->
        json(conn, %{
          events: Sharing.list_events(device, 7, link.code),
          view_count: link.view_count || 0,
          download_count: link.download_count || 0
        })

      _missing ->
        ControllerHelpers.error(conn, :not_found, "not found")
    end
  end

  def show(conn, %{"id" => code} = params) do
    case live_link_here(conn, code) do
      {:ok, %Sharing.ShortLink{password_verifier: verifier} = link} when is_binary(verifier) ->
        json(conn, %{short_link: public_json(link, reveal: false)})

      {:ok, _link} ->
        case Sharing.consume_short_link(code, "view", visit(conn, params)) do
          {:error, :not_found} ->
            ControllerHelpers.error(conn, :not_found, "not found")

          {:ok, link} ->
            json(conn, %{short_link: public_json(link)})
        end

      error ->
        not_found(conn, error)
    end
  end

  def unlock(conn, %{"id" => code} = params) do
    password = params |> Map.get("password", "") |> to_string()

    with {:ok, _link} <- live_link_here(conn, code) do
      case Sharing.unlock_short_link(
             code,
             password,
             Phemera.Rooms.connecting_ip(conn),
             visit(conn, params)
           ) do
        {:ok, link} ->
          json(conn, %{short_link: public_json(link)})

        {:error, :not_found} ->
          ControllerHelpers.error(conn, :not_found, "not found")

        {:error, :invalid_password} ->
          ControllerHelpers.error(conn, :unauthorized, "incorrect password")

        {:error, :not_protected} ->
          ControllerHelpers.error(conn, :unprocessable_entity, "this link has no password")

        {:error, :rate_limited} ->
          ControllerHelpers.error(
            conn,
            :too_many_requests,
            "Too many attempts. Wait a few minutes and try again."
          )
      end
    else
      error -> not_found(conn, error)
    end
  end

  def download(conn, %{"id" => code} = params) do
    case live_link_here(conn, code) do
      {:ok, link} ->
        allowed = Sharing.short_link_download_allowed?(link, Map.get(params, "token"))

        case {allowed, metadata_range(conn, link)} do
          {false, _range} -> ControllerHelpers.error(conn, :unauthorized, "password required")
          {true, nil} -> counted_download(conn, code)
          {true, bytes} -> send_metadata(conn, link, bytes)
        end

      error ->
        not_found(conn, error)
    end
  end

  defp live_link_here(conn, code) do
    origin = conn |> get_req_header("origin") |> List.first()

    with %Sharing.ShortLink{} = link <- Sharing.get_live_short_link(code),
         :ok <- CustomDomains.allowed?(link, origin) do
      {:ok, link}
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  defp not_found(conn, {:error, {:moved, url}}),
    do: conn |> put_status(:not_found) |> json(%{error: "not found", redirect: url})

  defp not_found(conn, _error), do: ControllerHelpers.error(conn, :not_found, "not found")

  defp visit(conn, params), do: PhemeraWeb.Visit.from_conn(conn, params, referrer: :param)

  defp public_json(link, opts \\ []) do
    design = LinkDesigns.for_device_id(link.device_id)

    link
    |> Sharing.short_link_json(opts)
    |> Map.put(:design, design && LinkDesigns.json(design))
  end

  defp counted_download(conn, code) do
    case Sharing.consume_short_link(code, "download") do
      {:ok, %{transfer: %{r2_key: key, filename: filename}}} ->
        redirect_to_object(conn, ObjectStore.presign_get(key, filename: filename))

      _missing ->
        ControllerHelpers.error(conn, :not_found, "not found")
    end
  end

  defp metadata_range(conn, %{
         transfer: %{secret: %{"cipher" => "secretstream-xchacha20poly1305"}, byte_size: size}
       })
       when is_integer(size) and size > @metadata_range_bytes do
    with ["bytes=0-" <> last] <- get_req_header(conn, "range"),
         {last, ""} when last >= 0 and last < @metadata_range_bytes <- Integer.parse(last) do
      last + 1
    else
      _other -> nil
    end
  end

  defp metadata_range(_conn, _link), do: nil

  defp send_metadata(conn, link, bytes) do
    with {:ok, transfer} <- Sharing.short_link_file(link),
         {:ok, data} when byte_size(data) > 0 <- ObjectStore.read_prefix(transfer.r2_key, bytes) do
      conn
      |> put_resp_content_type("application/octet-stream", nil)
      |> put_resp_header("cache-control", "no-store")
      |> put_resp_header("content-range", "bytes 0-#{byte_size(data) - 1}/#{transfer.byte_size}")
      |> send_resp(206, data)
    else
      _missing -> ControllerHelpers.error(conn, :not_found, "not found")
    end
  end

  defp redirect_to_object(conn, url) do
    if String.starts_with?(url, ["http://", "https://"]) do
      redirect(conn, external: url)
    else
      redirect(conn, to: url)
    end
  end
end
