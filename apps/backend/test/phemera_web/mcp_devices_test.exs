defmodule PhemeraWeb.MCPDevicesTest do
  use PhemeraWeb.ConnCase, async: true

  alias Phemera.Accounts
  alias Phemera.Accounts.Device
  alias Phemera.DeviceCrypto
  alias Phemera.ObjectStore
  alias Phemera.Repo
  alias Phemera.Rooms
  alias Phemera.Sharing

  @network Rooms.ip_hash("127.0.0.1")

  setup do
    {:ok, token, assistant} =
      Accounts.create_session(
        %{"id" => Ecto.UUID.generate(), "display_name" => "Claude"},
        "elsewhere"
      )

    {browser_public, browser_private} = DeviceCrypto.generate_key_pair()

    {:ok, browser_token, browser} =
      Accounts.create_session(
        %{
          "id" => Ecto.UUID.generate(),
          "display_name" => "Laptop",
          "public_key" => browser_public
        },
        @network
      )

    %{
      token: token,
      assistant: assistant,
      browser: browser,
      browser_token: browser_token,
      browser_private: browser_private
    }
  end

  test "using the server puts the assistant on the caller's network with a key of its own",
       %{token: token, assistant: assistant, browser: browser} do
    %{"devices" => devices} = tool(token, "list_devices")

    assert [
             %{
               "id" => id,
               "display_name" => "Laptop",
               "relation" => "nearby",
               "can_receive" => true
             }
           ] =
             devices

    assert id == browser.id

    assistant = Repo.get!(Device, assistant.id)
    assert assistant.ip_hash == @network
    assert {:ok, <<0x30, _rest::binary-size(90)>>} = Base.decode64(assistant.public_key)
    assert Enum.map(Accounts.peers_json(browser), & &1.id) == [assistant.id]
  end

  test "a sent message reaches the browser live and only its key opens it",
       %{token: token, browser: browser, browser_private: browser_private} do
    Phoenix.PubSub.subscribe(Phemera.PubSub, "device:#{browser.id}")

    %{"sent" => %{"id" => id, "to" => %{"name" => "Laptop"}, "max_opens" => 1}} =
      tool(token, "send_message", %{
        "device_id" => browser.id,
        "text" => "Meeting moved to 3pm ✓",
        "max_opens" => 1,
        "expires_in" => "1h"
      })

    assert_receive {:room_event, %{type: "text_received", id: ^id}}
    transfer = Repo.get!(Sharing.Transfer, id)
    assert transfer.body != "Meeting moved to 3pm ✓"

    assert DeviceCrypto.open_text(transfer.secret, transfer.body, browser_private) ==
             {:ok, "Meeting moved to 3pm ✓"}
  end

  test "a sent file is stored encrypted and offered to the browser",
       %{token: token, browser: browser, browser_private: browser_private} do
    Phoenix.PubSub.subscribe(Phemera.PubSub, "device:#{browser.id}")

    %{"sent" => %{"id" => id, "kind" => "file"}} =
      tool(token, "send_file", %{
        "device_id" => browser.id,
        "filename" => "../notes.md",
        "content_base64" => Base.encode64("# Notes\n")
      })

    assert_receive {:room_event, %{type: "transfer_offered", id: ^id}}
    transfer = Repo.get!(Sharing.Transfer, id)
    assert {transfer.filename, transfer.status} == {"secret.anyshare", "uploaded"}
    {:ok, ciphertext} = ObjectStore.get(transfer.r2_key, 1_000_000)

    assert DeviceCrypto.open_file(transfer.secret, ciphertext, browser_private) ==
             {:ok, %{filename: "notes.md", content_type: "text/markdown", bytes: "# Notes\n"}}
  end

  test "what a browser sends lands in the inbox and opens within its limit",
       %{token: token, browser: browser} do
    tool(token, "list_devices")
    assistant_key = assistant_public_key(token)

    {:ok, secret, body} = DeviceCrypto.seal_text("hello assistant", assistant_key)

    {:ok, message, _recipient} =
      Sharing.create_transfer(browser, %{
        "recipient_id" => assistant_id(token),
        "kind" => "text",
        "body" => body,
        "secret" => secret,
        "max_downloads" => 1
      })

    {:ok, secret, ciphertext} =
      DeviceCrypto.seal_file("pixel.png", "image/png", "PNGDATA", assistant_key)

    {:ok, file, _recipient} =
      Sharing.create_transfer(browser, %{
        "recipient_id" => assistant_id(token),
        "kind" => "file",
        "filename" => "secret.anyshare",
        "content_type" => "application/octet-stream",
        "byte_size" => byte_size(ciphertext),
        "secret" => secret
      })

    :ok = ObjectStore.put(file.r2_key, ciphertext, "application/octet-stream")
    {:ok, _file} = Sharing.complete_transfer(browser, file.id)

    %{"items" => items} = tool(token, "list_inbox")
    assert Enum.map(items, & &1["kind"]) |> Enum.sort() == ["file", "text"]
    assert Enum.all?(items, &(&1["from"]["name"] == "Laptop"))

    assert %{"text" => "hello assistant", "opens" => 1} =
             tool(token, "read_message", %{"id" => message.id})

    assert %{"isError" => true} = call_tool(token, "read_message", %{"id" => message.id})

    result = call_tool(token, "read_file", %{"id" => file.id})
    refute result["isError"]
    assert result["structuredContent"]["filename"] == "pixel.png"

    assert [%{"type" => "text"}, %{"type" => "image", "mimeType" => "image/png", "data" => data}] =
             result["content"]

    assert Base.decode64!(data) == "PNGDATA"
  end

  test "a browser's token can send but never gets its key replaced",
       %{browser: browser, browser_token: browser_token, token: token} do
    original_key = browser.public_key
    assistant = assistant_id(token)
    tool(token, "list_devices")

    assert %{"sent" => _} =
             tool(browser_token, "send_message", %{"device_id" => assistant, "text" => "hi"})

    assert %{"isError" => true, "structuredContent" => %{"error" => message}} =
             call_tool(browser_token, "read_message", %{"id" => Ecto.UUID.generate()})

    assert message =~ "browser device"
    assert Repo.get!(Device, browser.id).public_key == original_key
  end

  test "devices out of reach can't be sent to", %{token: token} do
    {:ok, _token, stranger} =
      Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "another-network")

    assert %{"isError" => true, "structuredContent" => %{"error" => message}} =
             call_tool(token, "send_message", %{"device_id" => stranger.id, "text" => "hi"})

    assert message =~ "list_devices"
  end

  defp assistant_id(token), do: Accounts.authenticate(token).id
  defp assistant_public_key(token), do: Accounts.authenticate(token).public_key

  defp call_tool(token, name, arguments) do
    build_conn()
    |> put_req_header("authorization", "Bearer #{token}")
    |> put_req_header("content-type", "application/json")
    |> post(
      "/mcp",
      Jason.encode!(%{
        "jsonrpc" => "2.0",
        "id" => 1,
        "method" => "tools/call",
        "params" => %{"name" => name, "arguments" => arguments}
      })
    )
    |> json_response(200)
    |> Map.fetch!("result")
  end

  defp tool(token, name, arguments \\ %{}) do
    result = call_tool(token, name, arguments)
    refute result["isError"], inspect(result)
    result["structuredContent"]
  end
end
