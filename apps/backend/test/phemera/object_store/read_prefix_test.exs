defmodule Phemera.ObjectStore.ReadPrefixTest.R2 do
  import Plug.Conn

  def init(agent), do: agent

  def call(conn, agent) do
    Agent.update(agent, &[get_req_header(conn, "range") | &1])
    send_resp(conn, 206, String.duplicate("c", 4149))
  end
end

defmodule Phemera.ObjectStore.ReadPrefixTest do
  use ExUnit.Case, async: false

  alias Phemera.ObjectStore

  setup do
    original = Application.get_env(:phemera, :r2)
    on_exit(fn -> Application.put_env(:phemera, :r2, original) end)
    :ok
  end

  test "reads only the first bytes of a local object" do
    Application.put_env(:phemera, :r2, %{})
    key = "transfers/read-prefix/#{Ecto.UUID.generate()}/secret.anyshare"
    root = Application.get_env(:phemera, :storage_path, Path.expand("tmp/storage"))
    path = Path.join(root, key)
    File.mkdir_p!(Path.dirname(path))
    File.write!(path, String.duplicate("a", 100) <> String.duplicate("b", 100))
    on_exit(fn -> File.rm(path) end)

    assert ObjectStore.read_prefix(key, 100) == {:ok, String.duplicate("a", 100)}

    assert ObjectStore.read_prefix(key, 1_000) ==
             {:ok, String.duplicate("a", 100) <> String.duplicate("b", 100)}

    assert ObjectStore.read_prefix("transfers/read-prefix/missing/file", 100) ==
             {:error, :not_found}
  end

  test "asks R2 for exactly the requested range" do
    agent = start_supervised!({Agent, fn -> [] end})

    server =
      start_supervised!({Bandit, plug: {__MODULE__.R2, agent}, port: 0, ip: {127, 0, 0, 1}})

    {:ok, {_ip, port}} = ThousandIsland.listener_info(server)

    Application.put_env(:phemera, :r2, %{
      access_key_id: "access",
      secret_access_key: "secret",
      bucket: "test-files",
      endpoint: "http://127.0.0.1:#{port}",
      region: "auto"
    })

    assert {:ok, data} = ObjectStore.read_prefix("transfers/x/secret.anyshare", 4149)
    assert byte_size(data) == 4149
    assert Agent.get(agent, & &1) == [["bytes=0-4148"]]
  end
end
