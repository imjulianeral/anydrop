defmodule Phemera.DeviceKeys do
  @moduledoc """
  Key pairs the server holds for assistant devices, the ones the MCP server
  acts as. With the private key here the server can encrypt what the device
  sends and decrypt what it receives, so transfers to and from these devices
  are not end-to-end encrypted against the server.

  A device gets a key pair the first time it needs one, and only if it has
  no public key yet: a browser device already published its own, and the
  server must never replace it (its owner could no longer open anything).
  """
  import Ecto.Query

  alias Phemera.Accounts
  alias Phemera.Accounts.Device
  alias Phemera.DeviceCrypto
  alias Phemera.Repo
  alias Phemera.RoomEvents

  @salt "device private key at rest"

  @doc "The device's private key, creating its key pair on first use."
  @spec ensure(Device.t()) ::
          {:ok, Device.t(), DeviceCrypto.private_key()}
          | {:error, :key_held_by_browser | :key_unreadable}
  def ensure(%Device{} = device) do
    Repo.transaction(fn ->
      device = Repo.one!(from(d in Device, where: d.id == ^device.id, lock: "FOR UPDATE"))

      case fetch(device.id) do
        {:ok, private_key} -> {device, private_key}
        :unreadable -> Repo.rollback(:key_unreadable)
        :none when is_nil(device.public_key) -> create(device)
        :none -> Repo.rollback(:key_held_by_browser)
      end
    end)
    |> case do
      {:ok, {device, private_key}} -> {:ok, device, private_key}
      {:error, reason} -> {:error, reason}
    end
  end

  defp fetch(device_id) do
    case Repo.one(
           from(k in "device_keys", where: k.device_id == ^device_id, select: k.private_key)
         ) do
      nil -> :none
      sealed -> unseal(sealed)
    end
  end

  defp create(device) do
    {public_key, private_key} = DeviceCrypto.generate_key_pair()

    Repo.insert_all("device_keys", [
      %{device_id: device.id, private_key: seal(private_key), inserted_at: DateTime.utc_now()}
    ])

    device = device |> Device.changeset(%{public_key: public_key}) |> Repo.update!()
    RoomEvents.broadcast(device, "peer_updated", Accounts.peer_json(device))
    {device, private_key}
  end

  defp seal(private_key),
    do: Plug.Crypto.MessageEncryptor.encrypt(private_key, secret(), secret())

  defp unseal(sealed) do
    case Plug.Crypto.MessageEncryptor.decrypt(sealed, secret(), secret()) do
      {:ok, private_key} -> {:ok, private_key}
      :error -> :unreadable
    end
  end

  defp secret do
    PhemeraWeb.Endpoint.config(:secret_key_base)
    |> Plug.Crypto.KeyGenerator.generate(@salt, length: 32, cache: Plug.Crypto.Keys)
  end
end
