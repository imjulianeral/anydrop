defmodule PhemeraWeb.PlanFeaturesTest do
  @moduledoc """
  The features each plan unlocks, with the rules switched on. Other tests run
  with them open (config/test.exs).
  """
  use PhemeraWeb.ConnCase, async: true

  alias Phemera.Accounts
  alias Phemera.Auth
  alias Phemera.Auth.User
  alias Phemera.DeviceOwnership
  alias Phemera.Groups
  alias Phemera.PlanFixture
  alias Phemera.Plans
  alias Phemera.Repo
  alias Phemera.Sharing

  setup do
    Plug.CSRFProtection.delete_csrf_token()
    PlanFixture.enforce()
  end

  test "each feature starts at its plan and stays in the larger ones" do
    assert Plans.catalog().features == %{
             devices: "pro",
             link: "pro",
             customization: "team",
             groups: "team",
             dashboard: "team",
             mcp: "team"
           }

    for {plan, included} <- [
          {"free", []},
          {"pro", [:devices, :link]},
          {"team", [:devices, :link, :customization, :groups, :dashboard, :mcp]},
          {"multi_team", [:devices, :link, :customization, :groups, :dashboard, :mcp]},
          {"enterprise", [:devices, :link, :customization, :groups, :dashboard, :mcp]}
        ],
        feature <- [:devices, :link, :customization, :groups, :dashboard, :mcp] do
      assert Plans.includes?(plan, feature) == feature in included
    end
  end

  test "links need Pro: a guest device is refused, with the plan to choose" do
    {token, _device} = device("Guest")

    body =
      request(token, :post, "/api/v1/short_links", %{url: "https://example.com/a"})
      |> json_response(402)

    assert body["code"] == "plan_required"
    assert body["feature"] == "link"
    assert body["plan"] == "pro"
    assert body["error"] =~ "Links come with Pro"

    {pro_token, _pro} = device("Pro", plan: "pro")

    assert request(pro_token, :post, "/api/v1/short_links", %{url: "https://example.com/a"})
           |> json_response(201)
  end

  test "a file or message for a link needs Pro, one for a nearby device doesn't" do
    {_token, guest} = device("Guest")
    {_token, nearby} = device("Nearby")
    {_token, pro} = device("Pro", plan: "pro")

    assert {:error, {:plan_limit, {:feature, :link, "pro"}}} =
             Sharing.create_transfer(guest, message())

    assert {:ok, _transfer, _recipient} =
             Sharing.create_transfer(guest, Map.put(message(), "recipient_id", nearby.id))

    assert {:ok, transfer, nil} = Sharing.create_transfer(pro, message())
    assert {:ok, _link} = Sharing.mint_short_link(pro, transfer)
  end

  test "links made on a plan stay listed and deletable after it ends" do
    {_token, device} = device("Pro", plan: "pro")
    {:ok, link} = Sharing.create_short_link(device, "https://example.com/a")

    Repo.update_all(User, set: [plan: "free"])

    assert [%{code: code}] = Sharing.list_short_links(device)
    assert code == link.code

    assert {:error, {:plan_limit, {:feature, :link, "pro"}}} =
             Sharing.create_short_link(device, "https://example.com/b")

    assert :ok = Sharing.delete_short_link(device, link.code)
  end

  test "saving a device needs Pro" do
    {_token, device} = device("Desk")
    free = user("free")
    pro = user("pro")

    assert {:error, {:plan_limit, {:feature, :devices, "pro"}}} =
             DeviceOwnership.save_current(free, device, "Desk")

    assert {:ok, saved} = DeviceOwnership.save_current(pro, device, "Desk")
    assert saved.user_id == pro.id
  end

  test "saved devices reach each other across networks only while the plan lasts" do
    owner = user("pro")
    {_token, desk} = device("Desk", network: "home")
    {_token, laptop} = device("Laptop", network: "office")
    {:ok, desk} = DeviceOwnership.save_current(owner, desk, "Desk")
    {:ok, laptop} = DeviceOwnership.save_current(owner, laptop, "Laptop")

    assert Accounts.visible_peer(desk, laptop.id)

    Repo.update_all(User, set: [plan: "free"])

    refute Accounts.visible_peer(desk, laptop.id)
    assert [%{id: id}] = DeviceOwnership.list_owned(owner) |> Enum.filter(&(&1.id == desk.id))
    assert id == desk.id
  end

  test "making or changing a group needs Team; deleting one doesn't" do
    {guest_token, _guest} = device("Guest")
    {pro_token, _pro} = device("Pro", plan: "pro")
    {team_token, team} = device("Team", plan: "team")

    for token <- [guest_token, pro_token] do
      body = request(token, :post, "/api/v1/groups", %{name: "Studio"}) |> json_response(402)
      assert body["feature"] == "groups"
      assert body["plan"] == "team"
    end

    group =
      request(team_token, :post, "/api/v1/groups", %{name: "Studio"})
      |> json_response(201)
      |> Map.fetch!("group")

    Repo.update_all(User, set: [plan: "free"])

    assert {:error, {:plan_limit, {:feature, :groups, "team"}}} =
             Groups.update(team, group["id"], %{"name" => "Renamed"})

    assert request(team_token, :delete, "/api/v1/groups/#{group["id"]}") |> response(204)
  end

  test "sending to a group needs Team, even for a member of someone else's" do
    {_token, owner} = device("Owner", plan: "team")
    {_token, member} = device("Member")
    {:ok, group} = Groups.create(owner, %{"name" => "Studio", "member_ids" => [member.id]})
    to_group = message() |> Map.put("group_id", group.id) |> Map.put("recipient_id", owner.id)

    assert {:error, {:plan_limit, {:feature, :groups, "team"}}} =
             Sharing.create_transfer(member, to_group)

    assert {:ok, _transfer, _recipient} =
             Sharing.create_transfer(owner, Map.put(to_group, "recipient_id", member.id))
  end

  test "an account's own devices are only nearby ones without a plan that saves them" do
    owner = user("pro")
    {_token, desk} = device("Desk")
    {_token, laptop} = device("Laptop")
    {:ok, desk} = DeviceOwnership.save_current(owner, desk, "Desk")
    {:ok, _laptop} = DeviceOwnership.save_current(owner, laptop, "Laptop")

    assert [%{relation: "mine"}] = Accounts.peers_json(desk)

    Repo.update_all(User, set: [plan: "free"])

    assert [%{relation: "nearby"}] = Accounts.peers_json(desk)
  end

  test "the dashboard needs Team, for a guest device and for an account" do
    {guest_token, _guest} = device("Guest")
    {token, _device} = device("Desk")

    body = build_conn() |> device_header(guest_token) |> get("/auth/dashboard")
    assert json_response(body, 402)["feature"] == "dashboard"

    assert account(user("pro"), token) |> get("/auth/dashboard") |> json_response(402)
    assert account(user("team"), token) |> get("/auth/dashboard") |> json_response(200)
  end

  describe "the MCP server" do
    test "takes a device saved to an account on Team, never an anonymous one" do
      {guest_token, _guest} = device("Guest")
      {pro_token, _pro} = device("Pro", plan: "pro")
      {team_token, team} = device("Team", plan: "team")

      for token <- [guest_token, pro_token] do
        conn = mcp(token)
        body = json_response(conn, 403)
        assert body["code"] == "plan_required"
        assert body["feature"] == "mcp"
        assert body["plan"] == "team"
        assert get_resp_header(conn, "cache-control") == ["no-store"]
      end

      assert %{"result" => %{}} = team_token |> mcp() |> json_response(200)

      owner = Repo.get!(User, team.user_id)
      assert {:ok, _device} = DeviceOwnership.remove(owner, team.id)
      assert team_token |> mcp() |> json_response(403)
    end

    test "an account on Team creates an assistant's device and gets its token once" do
      owner = user("team")

      created =
        owner
        |> account(nil)
        |> post("/auth/devices/assistants", %{name: "Claude"})
        |> json_response(201)

      assert created["device"]["display_name"] == "Claude"
      assert created["token"] =~ ~r/^[0-9a-f]{64}$/
      assert %{"result" => %{}} = created["token"] |> mcp() |> json_response(200)
      refute Repo.get!(Accounts.Device, created["device"]["id"]).token_digest == created["token"]

      refused =
        user("pro")
        |> account(nil)
        |> post("/auth/devices/assistants", %{name: "Claude"})
        |> json_response(402)

      assert refused["feature"] == "mcp"
    end

    test "wrong tokens from one network are counted, then turned away" do
      for _attempt <- 1..21 do
        assert "not-a-token" |> mcp() |> json_response(401)
      end

      conn = mcp("not-a-token")
      assert json_response(conn, 429)["code"] == "rate_limited"
      assert get_resp_header(conn, "retry-after") == ["900"]
    end

    test "one device is held to a request rate" do
      {token, _device} = device("Team", plan: "team")

      for _request <- 1..120 do
        assert token |> mcp() |> response(200)
      end

      conn = mcp(token)
      assert json_response(conn, 429)["code"] == "rate_limited"
      assert get_resp_header(conn, "retry-after") == ["60"]
    end
  end

  test "the session tells the app which plan is in effect" do
    person = user("pro")
    body = account(person, nil) |> get("/auth/session") |> json_response(200)

    assert body["user"]["plan"] == "pro"
    assert body["user"]["effective_plan"] == "pro"
  end

  defp device(name, options \\ []) do
    {:ok, token, device} =
      Accounts.create_session(
        %{"id" => Ecto.UUID.generate(), "display_name" => name},
        Keyword.get(options, :network, "plan-features")
      )

    device = if plan = options[:plan], do: PlanFixture.on_plan(device, plan), else: device
    {token, device}
  end

  defp user(plan), do: Repo.insert!(%User{name: "On #{plan}", plan: plan})

  defp request(token, method, path, params \\ %{}) do
    build_conn()
    |> put_req_header("authorization", "Bearer #{token}")
    |> dispatch(@endpoint, method, path, params)
  end

  defp device_header(conn, token), do: put_req_header(conn, "x-device-token", token)

  defp mcp(token) do
    build_conn()
    |> put_req_header("authorization", "Bearer #{token}")
    |> post("/mcp", %{"jsonrpc" => "2.0", "id" => 1, "method" => "ping"})
  end

  defp account(user, device_token) do
    conn =
      build_conn()
      |> init_test_session(account_token: Auth.issue_token("session", user.id))
      |> put_req_header("origin", Auth.origin())

    if device_token, do: device_header(conn, device_token), else: conn
  end

  defp message do
    %{
      "kind" => "text",
      "body" => Base.encode64(:crypto.strong_rand_bytes(64)),
      "secret" => %{
        "version" => 1,
        "kdf" => "argon2id",
        "memory" => 65_536,
        "iterations" => 3,
        "parallelism" => 4,
        "cipher" => "aes-256-gcm",
        "salt" => Base.encode64(:crypto.strong_rand_bytes(16)),
        "iv" => Base.encode64(:crypto.strong_rand_bytes(12))
      }
    }
  end
end
