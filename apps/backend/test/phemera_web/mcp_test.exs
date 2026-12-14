defmodule PhemeraWeb.MCPTest do
  use PhemeraWeb.ConnCase, async: true

  alias Phemera.Accounts
  alias Phemera.Audience.Visit
  alias Phemera.Sharing

  @iphone "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"

  setup do
    {:ok, token, device} = Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "mcp-test")
    %{token: token, device: device}
  end

  describe "transport" do
    test "only POST is served", %{token: token} do
      conn = token |> client() |> get("/mcp")
      assert response(conn, 405) == ""
      assert get_resp_header(conn, "allow") == ["POST"]
    end

    test "a device token is required" do
      conn = build_conn() |> post("/mcp", rpc("ping"))
      assert json_response(conn, 401)
      assert get_resp_header(conn, "www-authenticate") == [~s(Bearer realm="phemera")]
    end

    test "browsers on other sites are refused", %{token: token} do
      conn =
        token
        |> client()
        |> put_req_header("origin", "https://evil.example")
        |> post("/mcp", rpc("ping"))

      assert response(conn, 403)
    end

    test "unsupported protocol versions are refused", %{token: token} do
      conn =
        token
        |> client()
        |> put_req_header("mcp-protocol-version", "1999-01-01")
        |> post("/mcp", rpc("ping"))

      assert json_response(conn, 400)
    end

    test "notifications are accepted without a reply", %{token: token} do
      body = %{"jsonrpc" => "2.0", "method" => "notifications/initialized"}
      assert token |> client() |> post("/mcp", body) |> response(202) == ""
    end
  end

  describe "protocol" do
    test "initialize negotiates the version and advertises tools", %{token: token} do
      result = rpc_result(token, "initialize", %{"protocolVersion" => "2025-06-18"})

      assert result["protocolVersion"] == "2025-06-18"
      assert result["capabilities"] == %{"tools" => %{"listChanged" => false}}
      assert result["serverInfo"]["name"] == "phemera"
      assert result["instructions"] =~ "utm_source"

      assert rpc_result(token, "initialize", %{"protocolVersion" => "2020-01-01"})[
               "protocolVersion"
             ] ==
               "2025-11-25"
    end

    test "lists the tools with schemas and hints", %{token: token} do
      tools = rpc_result(token, "tools/list")["tools"]

      assert Enum.map(tools, & &1["name"]) == ~w(
               create_short_link list_short_links get_link_stats get_dashboard delete_short_link
               list_devices send_message send_file list_inbox read_message read_file
             )

      assert Enum.all?(tools, &(&1["inputSchema"]["type"] == "object"))
      delete = Enum.find(tools, &(&1["name"] == "delete_short_link"))
      assert delete["annotations"]["destructiveHint"]
    end

    test "unknown methods, unknown tools and batches are JSON-RPC errors", %{token: token} do
      assert %{"code" => -32_601} = error(token, rpc("resources/list"))
      assert %{"code" => -32_602} = error(token, rpc("tools/call", %{"name" => "nope"}))
      assert %{"code" => -32_600} = error(token, %{"_json" => [rpc("ping"), rpc("ping")]})
    end
  end

  describe "tools" do
    test "create, list and delete a permanent short link", %{token: token, device: device} do
      created =
        tool(token, "create_short_link", %{
          "url" => "https://example.com/launch",
          "expires_in" => "never",
          "max_opens" => 50
        })

      assert %{
               "code" => code,
               "kind" => "url",
               "destination" => "https://example.com/launch",
               "expires_at" => nil,
               "max_opens" => 50,
               "short_url" => short_url
             } = created["short_link"]

      assert short_url == "#{Phemera.Auth.origin()}/s/#{code}"

      assert %{"count" => 1, "short_links" => [%{"code" => ^code}]} =
               tool(token, "list_short_links", %{"kind" => "url"})

      assert %{"count" => 0} = tool(token, "list_short_links", %{"kind" => "file"})

      assert tool(token, "delete_short_link", %{"code" => String.downcase(code)}) == %{
               "deleted" => code
             }

      assert Sharing.list_short_links(device) == []
    end

    test "bad input comes back as a tool error the model can read", %{token: token} do
      assert %{"isError" => true, "structuredContent" => %{"error" => message}} =
               rpc_result(token, "tools/call", %{
                 "name" => "create_short_link",
                 "arguments" => %{"url" => "ftp://example.com"}
               })

      assert message =~ "http"

      assert %{"isError" => true} =
               rpc_result(token, "tools/call", %{
                 "name" => "create_short_link",
                 "arguments" => %{"url" => "https://example.com", "expires_in" => "forever"}
               })
    end

    test "stats cover the link's audience, and only the owner's links", %{
      token: token,
      device: device
    } do
      {:ok, link} = Sharing.create_short_link(device, "https://example.com")

      visit = %Visit{
        ip: "203.0.113.1",
        user_agent: @iphone,
        country: "FR",
        referrer: "https://www.linkedin.com/"
      }

      {:ok, _link} = Sharing.consume_short_link(link.code, "view", visit)

      stats = tool(token, "get_link_stats", %{"code" => link.code, "days" => 7})

      assert stats["human_opens"] == 1
      assert stats["unique_visitors"] == 1
      assert stats["short_link"]["views"] == 1
      assert stats["audience"]["top_countries"] == [%{"value" => "FR", "opens" => 1}]
      assert stats["audience"]["top_sources"] == [%{"value" => "linkedin.com", "opens" => 1}]

      {:ok, other_token, _other} =
        Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "mcp-test")

      assert %{"isError" => true} =
               rpc_result(other_token, "tools/call", %{
                 "name" => "get_link_stats",
                 "arguments" => %{"code" => link.code}
               })

      dashboard = tool(token, "get_dashboard", %{"days" => 7})
      assert dashboard["totals"]["views"] == 1
      assert dashboard["audience"]["unique_visitors"] == 1
      assert [%{"code" => code, "opens" => 1}] = dashboard["top_links"]
      assert code == link.code
      assert [%{"opens" => 1}] = dashboard["audience"]["busiest_hours_utc"]
    end
  end

  defp client(token) do
    build_conn()
    |> put_req_header("authorization", "Bearer #{token}")
    |> put_req_header("content-type", "application/json")
  end

  defp rpc(method, params \\ %{}),
    do: %{"jsonrpc" => "2.0", "id" => 1, "method" => method, "params" => params}

  defp rpc_result(token, method, params \\ %{}) do
    token
    |> client()
    |> post("/mcp", Jason.encode!(rpc(method, params)))
    |> json_response(200)
    |> Map.fetch!("result")
  end

  defp error(token, body) do
    token
    |> client()
    |> post("/mcp", Jason.encode!(body))
    |> json_response(200)
    |> Map.fetch!("error")
  end

  defp tool(token, name, arguments) do
    result = rpc_result(token, "tools/call", %{"name" => name, "arguments" => arguments})
    refute result["isError"], inspect(result)
    assert [%{"type" => "text", "text" => text}] = result["content"]
    assert Jason.decode!(text) == result["structuredContent"]
    result["structuredContent"]
  end
end
