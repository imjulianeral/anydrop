defmodule PhemeraWeb.MCP do
  @moduledoc """
  A Model Context Protocol server over Streamable HTTP, mounted at `/mcp`.

  It is stateless: every JSON-RPC request is a POST answered with a single
  JSON response, there is no session id and no server-initiated stream, so a
  GET is refused with 405. The tools are in `PhemeraWeb.MCP.Tools`.

  Clients authenticate with a device bearer token, and the device has to be
  saved to an account whose plan includes the MCP server (`Phemera.Plans`),
  so an anonymous device's token is refused. Wrong tokens are counted per
  network and requests per device; past the limit the answer is 429.
  Responses are never cached.
  """
  @behaviour Plug

  import Plug.Conn

  alias Phemera.Accounts
  alias Phemera.Auth.Throttle
  alias Phemera.Plans
  alias Phemera.RoomEvents
  alias Phemera.Rooms
  alias PhemeraWeb.MCP.Tools
  alias PhemeraWeb.Plugs.AuthenticateDevice

  @versions ["2025-11-25", "2025-06-18", "2025-03-26"]

  @instructions """
  Phemera shortens URLs and shares messages and files between devices. These \
  tools act as one Phemera device. Use list_devices to find devices that are \
  online nearby or saved to the same account, then send_message or send_file; \
  list_inbox, read_message and read_file handle what others send to this device. \
  Public message and file links are encrypted in the browser, so they can be \
  listed and measured here but not created or read. Add \
  ?utm_source=<channel>&utm_campaign=<name> to a short URL before posting it so \
  opens are attributed in get_link_stats and get_dashboard.\
  """

  @failed_auth_limit 20
  @failed_auth_seconds 15 * 60
  @request_limit 120
  @request_seconds 60

  @invalid_request -32_600
  @method_not_found -32_601
  @invalid_params -32_602

  @impl true
  def init(options), do: options

  @impl true
  def call(%Plug.Conn{method: "POST"} = conn, _options) do
    conn = put_resp_header(conn, "cache-control", "no-store")

    with {:ok, conn} <- check_origin(conn),
         {:ok, conn, device} <- authenticate(conn),
         {:ok, conn} <- check_plan(conn, device),
         {:ok, conn} <- check_rate(conn, device),
         {:ok, conn} <- check_version(conn) do
      device = keep_present(conn, device)
      conn |> message() |> handle(conn, device)
    else
      {:halt, conn} -> conn
    end
  end

  def call(conn, _options) do
    conn
    |> put_resp_header("cache-control", "no-store")
    |> put_resp_header("allow", "POST")
    |> send_resp(405, "")
    |> halt()
  end

  defp check_origin(conn) do
    origin = conn |> get_req_header("origin") |> List.first()

    if PhemeraWeb.Cors.allowed_origin?(origin),
      do: {:ok, conn},
      else: {:halt, conn |> send_resp(403, "") |> halt()}
  end

  defp authenticate(conn) do
    attempts = "mcp_auth:" <> Rooms.connecting_ip(conn)

    cond do
      Throttle.blocked?(attempts, @failed_auth_limit) ->
        {:halt, too_many(conn, @failed_auth_seconds)}

      device = conn |> AuthenticateDevice.bearer_token() |> Accounts.authenticate() ->
        {:ok, conn, device}

      true ->
        Throttle.hit(attempts, @failed_auth_limit, @failed_auth_seconds)

        {:halt,
         conn
         |> put_resp_header("www-authenticate", ~s(Bearer realm="phemera"))
         |> json(401, %{error: "unauthorized"})}
    end
  end

  defp check_plan(conn, device) do
    case Plans.check_feature(Plans.for_device(device), :mcp) do
      :ok ->
        {:ok, conn}

      {:error, {:feature, feature, plan} = reason} ->
        {:halt,
         json(conn, 403, %{
           error: Plans.limit_message(reason),
           code: "plan_required",
           feature: feature,
           plan: plan
         })}
    end
  end

  defp check_rate(conn, device) do
    case Throttle.hit("mcp:" <> device.id, @request_limit, @request_seconds) do
      :ok -> {:ok, conn}
      {:error, :rate_limited} -> {:halt, too_many(conn, @request_seconds)}
    end
  end

  defp too_many(conn, seconds) do
    conn
    |> put_resp_header("retry-after", Integer.to_string(seconds))
    |> json(429, %{error: "Too many requests. Try again later.", code: "rate_limited"})
  end

  defp keep_present(conn, device) do
    ip_hash = conn |> Rooms.connecting_ip() |> Rooms.ip_hash()
    was_online = Accounts.online?(device)

    if device.ip_hash != ip_hash or not was_online do
      {:ok, device} = Accounts.update_device(device, %{}, ip_hash)
      RoomEvents.broadcast(device, "peer_updated", Accounts.peer_json(device))
      device
    else
      :ok = Accounts.touch_seen_if_stale(device.id)
      device
    end
  end

  defp check_version(conn) do
    case get_req_header(conn, "mcp-protocol-version") do
      [version | _rest] when version not in @versions ->
        {:halt, json(conn, 400, %{error: "unsupported MCP protocol version #{version}"})}

      _supported ->
        {:ok, conn}
    end
  end

  defp message(%Plug.Conn{body_params: %{"_json" => _batch}}), do: :batch
  defp message(%Plug.Conn{body_params: %{"jsonrpc" => "2.0"} = message}), do: message
  defp message(_conn), do: :invalid

  defp handle(:batch, conn, _device),
    do: reply(conn, nil, {:error, @invalid_request, "batches are not supported"})

  defp handle(:invalid, conn, _device),
    do: reply(conn, nil, {:error, @invalid_request, "expected a JSON-RPC 2.0 message"})

  defp handle(%{"method" => method, "id" => id} = message, conn, device),
    do: reply(conn, id, dispatch(method, Map.get(message, "params") || %{}, device))

  defp handle(_notification_or_response, conn, _device),
    do: conn |> send_resp(202, "") |> halt()

  defp dispatch("initialize", params, _device) do
    requested = params["protocolVersion"]

    {:ok,
     %{
       protocolVersion: if(requested in @versions, do: requested, else: hd(@versions)),
       capabilities: %{tools: %{listChanged: false}},
       serverInfo: %{
         name: "phemera",
         title: "Phemera",
         version: :phemera |> Application.spec(:vsn) |> to_string()
       },
       instructions: @instructions
     }}
  end

  defp dispatch("ping", _params, _device), do: {:ok, %{}}
  defp dispatch("tools/list", _params, _device), do: {:ok, %{tools: Tools.list()}}

  defp dispatch("tools/call", %{"name" => name} = params, device) when is_binary(name) do
    arguments = Map.get(params, "arguments") || %{}

    if is_map(arguments) do
      case Tools.call(name, arguments, device) do
        {:ok, result, content} -> {:ok, tool_result(result, content)}
        {:ok, result} -> {:ok, tool_result(result, false)}
        {:error, message} -> {:ok, tool_result(%{error: message}, true)}
        :unknown_tool -> {:error, @invalid_params, "unknown tool: #{name}"}
      end
    else
      {:error, @invalid_params, "arguments must be an object"}
    end
  end

  defp dispatch("tools/call", _params, _device),
    do: {:error, @invalid_params, "tools/call needs a tool name"}

  defp dispatch(method, _params, _device),
    do: {:error, @method_not_found, "method not found: #{method}"}

  defp tool_result(result, content) when is_list(content) do
    %{content: content, structuredContent: result, isError: false}
  end

  defp tool_result(result, error?) do
    %{
      content: [%{type: "text", text: Jason.encode!(result)}],
      structuredContent: result,
      isError: error?
    }
  end

  defp reply(conn, id, {:ok, result}),
    do: json(conn, 200, %{jsonrpc: "2.0", id: id, result: result})

  defp reply(conn, id, {:error, code, message}),
    do: json(conn, 200, %{jsonrpc: "2.0", id: id, error: %{code: code, message: message}})

  defp json(conn, status, body) do
    conn
    |> put_resp_content_type("application/json")
    |> send_resp(status, Jason.encode!(body))
    |> halt()
  end
end
