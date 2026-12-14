defmodule Phemera.Mailer.CloudflareAdapterTest do
  use ExUnit.Case, async: true

  import Swoosh.Email

  alias Phemera.Mailer.CloudflareAdapter

  defmodule FakeWorker do
    @behaviour Plug

    import Plug.Conn

    @impl true
    def init(options), do: options

    @impl true
    def call(conn, test_pid) do
      {:ok, body, conn} = read_body(conn)

      send(
        test_pid,
        {:mail, conn.method, conn.request_path, get_req_header(conn, "authorization"), body}
      )

      status = if get_req_header(conn, "authorization") == ["Bearer right"], do: 202, else: 401
      send_resp(conn, status, ~s({"ok":true}))
    end
  end

  setup do
    server = start_supervised!({Bandit, plug: {FakeWorker, self()}, port: 0, ip: :loopback})
    {:ok, {_ip, port}} = ThousandIsland.listener_info(server)
    %{endpoint: "http://127.0.0.1:#{port}/internal/mail"}
  end

  defp invitation do
    new()
    |> to({"Ada", "ada@example.com"})
    |> from({"Phemera", "no-reply@mail.phemera.link"})
    |> reply_to("owner@example.com")
    |> subject("You're invited")
    |> text_body("Join us")
    |> html_body("<p>Join us</p>")
  end

  test "posts the message to the Worker route with the shared secret", %{endpoint: endpoint} do
    assert {:ok, _receipt} =
             CloudflareAdapter.deliver(invitation(), endpoint: endpoint, secret: "right")

    assert_receive {:mail, "POST", "/internal/mail", ["Bearer right"], body}

    assert Jason.decode!(body) == %{
             "to" => ["ada@example.com"],
             "subject" => "You're invited",
             "text" => "Join us",
             "html" => "<p>Join us</p>",
             "reply_to" => "owner@example.com"
           }
  end

  test "the sender is left to the Worker, and empty parts are left out" do
    payload =
      new()
      |> to("ada@example.com")
      |> subject("Hi")
      |> text_body("Hi")
      |> CloudflareAdapter.payload()

    assert payload == %{to: ["ada@example.com"], subject: "Hi", text: "Hi"}
  end

  test "a refused request is an error, not a delivery", %{endpoint: endpoint} do
    assert {:error, {:status, 401, _body}} =
             CloudflareAdapter.deliver(invitation(), endpoint: endpoint, secret: "wrong")
  end

  test "an unreachable Worker is an error" do
    assert {:error, _reason} =
             CloudflareAdapter.deliver(invitation(),
               endpoint: "http://127.0.0.1:1/internal/mail",
               secret: "right"
             )
  end
end
