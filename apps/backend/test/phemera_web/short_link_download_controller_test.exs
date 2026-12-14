defmodule PhemeraWeb.ShortLinkDownloadControllerTest do
  use PhemeraWeb.ConnCase, async: true

  import Ecto.Query

  alias Phemera.Accounts
  alias Phemera.Repo
  alias Phemera.Sharing
  alias Phemera.Sharing.LinkEvent
  alias Phemera.Sharing.LinkPassword
  alias Phemera.Sharing.ShortLink
  alias Phemera.Sharing.Transfer

  setup do
    {:ok, token, device} =
      Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "download-test")

    transfer =
      Repo.insert!(%Phemera.Sharing.Transfer{
        id: Ecto.UUID.generate(),
        sender_id: device.id,
        kind: "file",
        filename: "notes.txt",
        byte_size: 4,
        content_type: "text/plain",
        status: "uploaded",
        r2_key: "legacy/notes.txt",
        created_at: NaiveDateTime.utc_now(),
        expires_at: NaiveDateTime.add(NaiveDateTime.utc_now(), 21_600)
      })

    {:ok, link} = Sharing.mint_short_link(device, transfer)

    %{token: token, device: device, link: link}
  end

  test "records a download and redirects to the file", %{conn: conn, link: link} do
    conn =
      conn
      |> put_req_header("accept", "text/html,application/xhtml+xml")
      |> get("/api/v1/short_links/#{String.downcase(link.code)}/download")

    location = redirected_to(conn)
    assert location =~ "/api/v1/local_blobs/"
    assert Repo.get!(ShortLink, link.code).download_count == 1
    assert Repo.get!(ShortLink, link.code).view_count == 0

    assert [%LinkEvent{kind: "download"}] =
             Repo.all(from(event in LinkEvent, where: event.code == ^link.code))
  end

  test "does not treat opening the drop as a download", %{conn: conn, link: link} do
    conn = get(conn, "/api/v1/short_links/#{link.code}")
    assert json_response(conn, 200)["short_link"]["download_count"] == 0
    assert Repo.get!(ShortLink, link.code).view_count == 1
    assert Repo.get!(ShortLink, link.code).download_count == 0
  end

  test "legacy /s/:code does not start a file download", %{conn: conn, link: link} do
    conn = get(conn, "/s/#{link.code}")
    assert conn.status == 404
    assert Repo.get!(ShortLink, link.code).download_count == 0
  end

  test "returns not found for url drops", %{conn: conn, device: device} do
    {:ok, link} = Sharing.create_short_link(device, "https://example.com")
    conn = get(conn, "/api/v1/short_links/#{link.code}/download")
    assert json_response(conn, 404) == %{"error" => "not found"}
  end

  @streamed_secret %{
    "version" => 3,
    "kdf" => "hkdf-sha256",
    "password" => false,
    "cipher" => "secretstream-xchacha20poly1305"
  }

  defp stored_file_link(device, byte_size \\ 10_000, secret \\ @streamed_secret) do
    key = "transfers/metadata/#{Ecto.UUID.generate()}/secret.anyshare"
    root = Application.get_env(:phemera, :storage_path, Path.expand("tmp/storage"))
    path = Path.join(root, key)
    File.mkdir_p!(Path.dirname(path))
    File.write!(path, :binary.copy(<<7>>, byte_size))
    on_exit(fn -> File.rm(path) end)

    transfer =
      Repo.insert!(%Transfer{
        id: Ecto.UUID.generate(),
        sender_id: device.id,
        kind: "file",
        filename: "secret.anyshare",
        byte_size: byte_size,
        secret: secret,
        content_type: "application/octet-stream",
        status: "uploaded",
        r2_key: key,
        created_at: NaiveDateTime.utc_now(),
        expires_at: NaiveDateTime.add(NaiveDateTime.utc_now(), 21_600)
      })

    {:ok, link} = Sharing.mint_short_link(device, transfer)
    {link, transfer}
  end

  test "a small range from the start reads metadata without counting a download", %{
    conn: conn,
    device: device
  } do
    {link, transfer} = stored_file_link(device)

    conn =
      conn
      |> put_req_header("range", "bytes=0-4148")
      |> get("/api/v1/short_links/#{link.code}/download")

    assert conn.status == 206
    assert byte_size(conn.resp_body) == 4149
    assert get_resp_header(conn, "content-range") == ["bytes 0-4148/10000"]
    assert Repo.get!(ShortLink, link.code).download_count == 0
    assert Repo.get!(ShortLink, link.code).view_count == 0
    assert Repo.get!(Transfer, transfer.id).download_count == 0
    assert Repo.all(from(event in LinkEvent, where: event.code == ^link.code)) == []
  end

  test "a range past the metadata window is a counted download", %{conn: conn, device: device} do
    {link, _transfer} = stored_file_link(device)

    conn =
      conn
      |> put_req_header("range", "bytes=0-8192")
      |> get("/api/v1/short_links/#{link.code}/download")

    assert redirected_to(conn)
    assert Repo.get!(ShortLink, link.code).download_count == 1
  end

  test "a range that does not start at zero is a counted download", %{
    conn: conn,
    device: device
  } do
    {link, _transfer} = stored_file_link(device)

    conn =
      conn
      |> put_req_header("range", "bytes=100-200")
      |> get("/api/v1/short_links/#{link.code}/download")

    assert redirected_to(conn)
    assert Repo.get!(ShortLink, link.code).download_count == 1
  end

  test "a metadata read of a password-protected link still needs its token", %{
    conn: conn,
    device: device
  } do
    {link, _transfer} = stored_file_link(device)

    Repo.update!(
      Ecto.Changeset.change(link, password_verifier: LinkPassword.hash("four random words here"))
    )

    conn =
      conn
      |> put_req_header("range", "bytes=0-4148")
      |> get("/api/v1/short_links/#{link.code}/download")

    assert json_response(conn, 401) == %{"error" => "password required"}
    assert Repo.get!(ShortLink, link.code).download_count == 0
  end

  test "a file no larger than the metadata window is always a counted download", %{
    conn: conn,
    device: device
  } do
    {link, _transfer} = stored_file_link(device, 5_000)

    conn =
      conn
      |> put_req_header("range", "bytes=0-4148")
      |> get("/api/v1/short_links/#{link.code}/download")

    assert redirected_to(conn)
    assert Repo.get!(ShortLink, link.code).download_count == 1
  end

  test "a file that is not a streamed secret is always a counted download", %{
    conn: conn,
    device: device
  } do
    {link, _transfer} = stored_file_link(device, 10_000, nil)

    conn =
      conn
      |> put_req_header("range", "bytes=0-4148")
      |> get("/api/v1/short_links/#{link.code}/download")

    assert redirected_to(conn)
    assert Repo.get!(ShortLink, link.code).download_count == 1
  end
end
