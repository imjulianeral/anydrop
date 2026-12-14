defmodule PhemeraWeb.LocalBlobTest do
  use PhemeraWeb.ConnCase, async: false

  alias Phemera.Accounts
  alias Phemera.ObjectStore
  alias Phemera.Repo
  alias Phemera.Sharing
  alias Phemera.Sharing.Transfer

  setup do
    {:ok, _token, device} = Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "blob-test")

    {:ok, transfer, nil} =
      Sharing.create_transfer(device, %{
        "kind" => "file",
        "filename" => "secret.anyshare",
        "content_type" => "application/octet-stream",
        "byte_size" => 64,
        "secret" => %{
          "version" => 3,
          "kdf" => "hkdf-sha256",
          "password" => false,
          "cipher" => "aes-256-gcm",
          "iv" => Base.encode64(<<0::96>>)
        }
      })

    upload =
      ObjectStore.presign_put(transfer.r2_key,
        content_type: "application/octet-stream",
        byte_size: 64
      )

    %{device: device, transfer: transfer, upload_url: upload.url}
  end

  test "a write needs the grant its upload URL carries", %{transfer: transfer, upload_url: url} do
    bare = "/api/v1/local_blobs/" <> transfer.r2_key
    assert put_bytes(bare, 64).status == 404
    assert put_bytes(bare <> "?grant=forged", 64).status == 404

    other = String.replace(url, "secret.anyshare", "page.html")
    assert put_bytes(other, 64).status == 404

    assert put_bytes(url, 64).status == 201
    assert {:ok, 64} = ObjectStore.stored_size(transfer.r2_key)
  end

  test "a write stops at the declared size and keeps nothing", %{
    transfer: transfer,
    upload_url: url
  } do
    assert put_bytes(url, 3_000_000).status == 413
    assert {:error, :not_found} = ObjectStore.stored_size(transfer.r2_key)
  end

  test "a read needs a download URL and always answers as a download",
       %{transfer: transfer, upload_url: url} do
    assert put_bytes(url, 64).status == 201
    assert get(build_conn(), "/api/v1/local_blobs/" <> transfer.r2_key).status == 404
    assert get(build_conn(), url).status == 404

    conn = get(build_conn(), ObjectStore.presign_get(transfer.r2_key, filename: "x"))
    assert conn.status == 200
    assert byte_size(conn.resp_body) == 64
    assert ["application/octet-stream"] = get_resp_header(conn, "content-type")

    assert [~s(attachment; filename="secret.anyshare")] =
             get_resp_header(conn, "content-disposition")
  end

  test "completing a single upload checks what arrived", %{device: device, transfer: transfer} do
    assert {:error, :size_mismatch} = Sharing.complete_transfer(device, transfer.id)

    :ok = ObjectStore.put(transfer.r2_key, :binary.copy(<<0>>, 63), "application/octet-stream")
    assert {:error, :size_mismatch} = Sharing.complete_transfer(device, transfer.id)
    assert Repo.get!(Transfer, transfer.id).status == "pending"

    :ok = ObjectStore.put(transfer.r2_key, :binary.copy(<<0>>, 64), "application/octet-stream")
    assert {:ok, %{status: "uploaded"}} = Sharing.complete_transfer(device, transfer.id)
  end

  test "the routes don't exist when R2 is configured", %{transfer: transfer, upload_url: url} do
    original = Application.get_env(:phemera, :r2)

    Application.put_env(:phemera, :r2, %{
      access_key_id: "access",
      secret_access_key: "secret",
      bucket: "test-files",
      endpoint: "https://example.r2.cloudflarestorage.com",
      region: "auto"
    })

    on_exit(fn -> Application.put_env(:phemera, :r2, original) end)

    assert put_bytes(url, 64).status == 404
    assert get(build_conn(), "/api/v1/local_blobs/" <> transfer.r2_key).status == 404
  end

  defp put_bytes(url, size) do
    build_conn()
    |> put_req_header("content-type", "text/html")
    |> put(url, :binary.copy("A", size))
  end
end
