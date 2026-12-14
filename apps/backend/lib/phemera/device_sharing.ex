defmodule Phemera.DeviceSharing do
  @moduledoc """
  Sending and receiving between devices for a device whose keys the server
  holds (see `Phemera.DeviceKeys`): the assistant device behind the MCP server.

  Everything goes through the same transfers, limits, moderation and live
  events as a browser. The difference is where encryption happens: here the
  server seals and opens the content, so it sees the plaintext.
  """

  import Ecto.Query, only: [from: 2]

  alias Phemera.Accounts
  alias Phemera.Accounts.Device
  alias Phemera.DeviceCrypto
  alias Phemera.DeviceKeys
  alias Phemera.Moderation.Signals
  alias Phemera.ObjectStore
  alias Phemera.Repo
  alias Phemera.Sharing
  alias Phemera.Sharing.Transfer

  @max_file_bytes 10 * 1024 * 1024

  def max_file_bytes, do: @max_file_bytes

  @doc "Devices this one can send to right now, and whether each can receive."
  @spec devices(Device.t()) :: [map()]
  def devices(device) do
    _key = DeviceKeys.ensure(device)

    device
    |> Accounts.peers_json()
    |> Enum.map(fn peer ->
      peer
      |> Map.take([:id, :display_name, :device_kind, :relation, :saved, :last_seen_at])
      |> Map.put(:can_receive, is_binary(peer.public_key))
    end)
  end

  @spec send_text(Device.t(), String.t(), String.t(), map()) ::
          {:ok, Transfer.t(), Device.t()} | {:error, term()}
  def send_text(device, recipient_id, text, limits \\ %{}) do
    with {:ok, recipient} <- recipient(device, recipient_id),
         {:ok, secret, body} <- DeviceCrypto.seal_text(text, recipient.public_key),
         {:ok, transfer, recipient} <-
           Sharing.create_transfer(
             device,
             Map.merge(limits, %{
               "recipient_id" => recipient.id,
               "kind" => "text",
               "body" => body,
               "secret" => secret
             })
           ) do
      :ok = Sharing.deliver_text(transfer, recipient)
      {:ok, transfer, recipient}
    end
  end

  @doc """
  Encrypts and uploads a file of up to #{div(@max_file_bytes, 1024 * 1024)} MiB, screening its
  plaintext hashes like a browser upload, then offers it to the recipient.
  """
  @spec send_file(Device.t(), String.t(), String.t(), String.t(), binary(), map()) ::
          {:ok, Transfer.t(), Device.t()} | {:error, term()}
  def send_file(device, recipient_id, filename, content_type, bytes, limits \\ %{}) do
    with :ok <- check_size(bytes),
         {:ok, recipient} <- recipient(device, recipient_id),
         {:ok, secret, ciphertext} <-
           DeviceCrypto.seal_file(filename, content_type, bytes, recipient.public_key),
         {:ok, transfer, recipient} <-
           Sharing.create_transfer(
             device,
             Map.merge(limits, %{
               "recipient_id" => recipient.id,
               "kind" => "file",
               "filename" => "secret.anyshare",
               "content_type" => "application/octet-stream",
               "byte_size" => byte_size(ciphertext),
               "secret" => secret
             })
           ),
         :ok <- ObjectStore.put(transfer.r2_key, ciphertext, "application/octet-stream"),
         {:ok, transfer} <- Sharing.complete_transfer(device, transfer.id, nil, signals(bytes)) do
      :ok = Sharing.offer_transfer(transfer, recipient)
      {:ok, transfer, recipient}
    end
  end

  @doc "Items sent to this device, with who sent them."
  @spec inbox(Device.t()) :: [{Transfer.t(), Device.t() | nil}]
  def inbox(device) do
    transfers = Sharing.list_received(device)
    sender_ids = transfers |> Enum.map(& &1.sender_id) |> Enum.uniq()
    senders = Repo.all(from(d in Device, where: d.id in ^sender_ids)) |> Map.new(&{&1.id, &1})
    Enum.map(transfers, &{&1, Map.get(senders, &1.sender_id)})
  end

  @doc "Decrypts a message sent to this device. Counts as one open."
  @spec read_text(Device.t(), String.t()) ::
          {:ok, String.t(), Transfer.t()} | {:error, term()}
  def read_text(device, id) do
    with {:ok, device, private_key} <- DeviceKeys.ensure(device),
         %Transfer{kind: "text", recipient_id: recipient_id} = transfer
         when recipient_id == device.id <- Sharing.get_visible_transfer(device, id),
         {:ok, text} <- DeviceCrypto.open_text(transfer.secret, transfer.body, private_key),
         {:ok, transfer} <- Sharing.open_transfer(device, id) do
      {:ok, text, transfer}
    else
      {:error, reason} -> {:error, reason}
      :error -> {:error, :undecryptable}
      _other -> {:error, :not_found}
    end
  end

  @doc "Downloads and decrypts a file sent to this device. Counts as one download."
  @spec read_file(Device.t(), String.t()) ::
          {:ok, %{filename: String.t(), content_type: String.t(), bytes: binary()}}
          | {:error, term()}
  def read_file(device, id) do
    with {:ok, device, private_key} <- DeviceKeys.ensure(device),
         %Transfer{kind: "file", recipient_id: recipient_id} = transfer
         when recipient_id == device.id <- Sharing.get_visible_transfer(device, id),
         :ok <- check_stored_size(transfer),
         {:ok, ciphertext} <- ObjectStore.get(transfer.r2_key, transfer.byte_size),
         {:ok, file} <- DeviceCrypto.open_file(transfer.secret, ciphertext, private_key),
         {:ok, _transfer} <- Sharing.take_file(device, id) do
      {:ok, file}
    else
      {:error, reason} -> {:error, reason}
      :error -> {:error, :undecryptable}
      _other -> {:error, :not_found}
    end
  end

  defp recipient(device, id) do
    case Accounts.visible_peer(device, id) do
      nil -> {:error, :recipient_not_found}
      %Device{public_key: key} when not is_binary(key) -> {:error, :recipient_has_no_key}
      recipient -> {:ok, recipient}
    end
  end

  defp check_size(bytes) when byte_size(bytes) in 1..@max_file_bytes, do: :ok
  defp check_size(_bytes), do: {:error, :file_too_large}

  defp check_stored_size(%Transfer{byte_size: size}) when size <= @max_file_bytes + 4096 + 20,
    do: :ok

  defp check_stored_size(_transfer), do: {:error, :file_too_large}

  defp signals(bytes),
    do: %Signals{md5: :crypto.hash(:md5, bytes), sha256: :crypto.hash(:sha256, bytes)}
end
