defmodule PhemeraWeb.CustomDomainTest do
  use PhemeraWeb.ConnCase, async: true

  alias Phemera.Accounts
  alias Phemera.Auth
  alias Phemera.Auth.User
  alias Phemera.Cloudflare.CustomHostnames
  alias Phemera.CustomDomains
  alias Phemera.CustomDomains.Domain
  alias Phemera.Repo
  alias Phemera.Sharing
  alias Phemera.Teams
  alias Phemera.Teams.Member

  setup do
    Plug.CSRFProtection.delete_csrf_token()
    :ok
  end

  test "the owner connects a domain; members see it but can't change it" do
    owner = team_owner()
    browser = account(owner)
    member_browser = account(team_member(owner))

    assert %{
             "domains" => [],
             "allowed" => 1,
             "access" => "owner",
             "setup" => %{"target" => target}
           } =
             account_request(browser, :get, "/auth/custom_domains") |> json_response(200)

    assert target == "cname.phemera.link"

    assert %{
             "domains" => [
               %{"hostname" => "links.acme.com", "status" => "active", "primary" => true}
             ]
           } =
             account_request(browser, :post, "/auth/custom_domains", %{
               hostname: " https://Links.Acme.com/ "
             })
             |> json_response(200)

    assert %{"access" => "member", "domains" => [%{"hostname" => "links.acme.com"}]} =
             account_request(member_browser, :get, "/auth/custom_domains") |> json_response(200)

    assert account_request(member_browser, :post, "/auth/custom_domains", %{
             hostname: "go.acme.com"
           })
           |> json_response(403)

    assert account_request(member_browser, :delete, "/auth/custom_domains/links.acme.com")
           |> json_response(403)

    assert %{"domains" => [%{"hostname" => "links.acme.com"}]} =
             account_request(browser, :post, "/auth/custom_domains", %{
               hostname: "links.acme.com"
             })
             |> json_response(200)
  end

  test "accounts without a team can't connect a domain" do
    browser = account(user("Solo"))

    assert %{"access" => "none", "domains" => []} =
             account_request(browser, :get, "/auth/custom_domains") |> json_response(200)

    assert %{"error" => "Custom domains are part of the Team and Multi Team plans."} =
             account_request(browser, :post, "/auth/custom_domains", %{
               hostname: "links.solo.com"
             })
             |> json_response(403)
  end

  test "a team whose plan lapsed can't connect a domain" do
    owner = team_owner()
    {:ok, _owner} = Teams.set_plan(owner, "free")

    assert %{"error" => "Custom domains are part of the Team and Multi Team plans."} =
             account(owner)
             |> account_request(:post, "/auth/custom_domains", %{hostname: "links.acme.com"})
             |> json_response(402)
  end

  test "apex, reserved and malformed hostnames are refused" do
    browser = account(team_owner())

    for hostname <- [
          "acme.com",
          "acme.co.uk",
          "acme.com.mx",
          "phemera.link",
          "links.phemera.link",
          "acme.workers.dev",
          "localhost",
          "links..acme.com",
          "-links.acme.com",
          "links_acme.com",
          "10.0.0.1",
          "",
          nil
        ] do
      assert account_request(browser, :post, "/auth/custom_domains", %{hostname: hostname})
             |> json_response(422),
             "expected #{inspect(hostname)} to be refused"
    end

    assert Repo.aggregate(Domain, :count) == 0
  end

  test "each hostname belongs to one team, and the plan sets how many a team has" do
    acme = account(team_owner())
    other = account(team_owner("Other"))

    account_request(acme, :post, "/auth/custom_domains", %{hostname: "links.acme.com"})
    |> json_response(200)

    assert %{"error" => "Another team already uses that hostname."} =
             account_request(other, :post, "/auth/custom_domains", %{hostname: "links.acme.com"})
             |> json_response(409)

    assert %{"error" => "Your plan includes 1 domain." <> _rest} =
             account_request(acme, :post, "/auth/custom_domains", %{hostname: "go.acme.com"})
             |> json_response(402)

    account_request(acme, :delete, "/auth/custom_domains/links.acme.com") |> json_response(200)

    assert %{"domains" => [%{"hostname" => "go.acme.com", "primary" => true}]} =
             account_request(acme, :post, "/auth/custom_domains", %{hostname: "go.acme.com"})
             |> json_response(200)
  end

  test "Multi Team connects several domains, and new links use the primary one" do
    owner = team_owner("Acme", "multi_team")
    %{device: device, browser: browser} = team_with_device(owner)

    for hostname <- ["links.acme.com", "go.acme.com"] do
      account_request(browser, :post, "/auth/custom_domains", %{hostname: hostname})
      |> json_response(200)
    end

    assert %{
             "allowed" => 10,
             "domains" => [
               %{"hostname" => "links.acme.com", "primary" => true},
               %{"hostname" => "go.acme.com", "primary" => false}
             ]
           } = account_request(browser, :get, "/auth/custom_domains") |> json_response(200)

    {:ok, first} = Sharing.create_short_link(device, "https://example.com/1")
    assert Sharing.short_link_json(first).host == "links.acme.com"

    assert %{"domains" => [%{"hostname" => "go.acme.com", "primary" => true}, _links]} =
             account_request(browser, :put, "/auth/custom_domains/go.acme.com/primary")
             |> json_response(200)

    {:ok, second} = Sharing.create_short_link(device, "https://example.com/2")
    assert Sharing.short_link_json(second).host == "go.acme.com"
    assert Sharing.short_link_json(first).host == "links.acme.com"

    assert %{"domains" => [%{"hostname" => "links.acme.com", "primary" => true}]} =
             account_request(browser, :delete, "/auth/custom_domains/go.acme.com")
             |> json_response(200)
  end

  test "losing the plan removes domains past what the new plan covers" do
    owner = team_owner("Acme", "multi_team")
    browser = account(owner)

    for hostname <- ["links.acme.com", "go.acme.com", "share.acme.com"] do
      account_request(browser, :post, "/auth/custom_domains", %{hostname: hostname})
      |> json_response(200)
    end

    {:ok, owner} = Teams.set_plan(owner, "team")
    :ok = CustomDomains.trim_to_plan(owner)

    assert [%Domain{hostname: "links.acme.com", primary: true}] = Repo.all(Domain)

    {:ok, owner} = Teams.set_plan(owner, "free")
    :ok = CustomDomains.trim_to_plan(owner)
    assert Repo.all(Domain) == []
  end

  test "links created with an active domain open only on it" do
    %{device: device, browser: browser} = team_with_device()
    {:ok, before} = Sharing.create_short_link(device, "https://example.com/before")

    account_request(browser, :post, "/auth/custom_domains", %{hostname: "links.acme.com"})
    |> json_response(200)

    {:ok, link} = Sharing.create_short_link(device, "https://example.com")
    assert Sharing.short_link_json(link).host == "links.acme.com"
    assert Sharing.short_link_json(before).host == nil

    assert %{"short_link" => %{"url" => "https://example.com", "host" => "links.acme.com"}} =
             public_get(link.code, "https://links.acme.com") |> json_response(200)

    assert %{"redirect" => redirect} =
             public_get(link.code, "https://phemera.link") |> json_response(404)

    assert redirect == "http://links.acme.com:3000/s/#{link.code}"

    assert public_get(before.code, "https://links.acme.com") |> json_response(404)
    {_token, stranger} = device("Stranger", "elsewhere")
    {:ok, foreign} = Sharing.create_short_link(stranger, "https://example.com")
    assert public_get(foreign.code, "https://links.acme.com") |> json_response(404)
    assert public_get(foreign.code, "https://phemera.link") |> json_response(200)

    assert public_get(link.code, nil) |> json_response(200)
  end

  test "password and download routes follow the same domain rule" do
    %{device: device, browser: browser} = team_with_device()

    account_request(browser, :post, "/auth/custom_domains", %{hostname: "links.acme.com"})
    |> json_response(200)

    {:ok, locked} =
      Sharing.create_short_link(device, "https://example.com", %{
        "password" => "correct horse battery"
      })

    unlock = fn origin ->
      build_conn()
      |> put_req_header("origin", origin)
      |> post("/api/v1/short_links/#{locked.code}/unlock", %{password: "correct horse battery"})
    end

    assert %{"redirect" => _url} = unlock.("https://phemera.link") |> json_response(404)

    assert %{"short_link" => %{"url" => _url}} =
             unlock.("https://links.acme.com") |> json_response(200)

    assert build_conn()
           |> put_req_header("origin", "https://phemera.link")
           |> get("/api/v1/short_links/#{locked.code}/download")
           |> json_response(404)
  end

  test "removing the domain moves its links back to the main site" do
    %{device: device, browser: browser} = team_with_device()

    account_request(browser, :post, "/auth/custom_domains", %{hostname: "links.acme.com"})
    |> json_response(200)

    {:ok, link} = Sharing.create_short_link(device, "https://example.com")

    assert %{"domains" => []} =
             account_request(browser, :delete, "/auth/custom_domains/links.acme.com")
             |> json_response(200)

    assert %{"short_link" => %{"host" => nil}} =
             public_get(link.code, "https://phemera.link") |> json_response(200)

    assert public_get(link.code, "https://links.acme.com") |> json_response(200)
  end

  test "deleting the team or its owner removes the domain" do
    for delete <- ["/auth/team", "/auth/account"] do
      owner = team_owner()
      browser = account(owner)

      account_request(browser, :post, "/auth/custom_domains", %{hostname: "links.acme.com"})
      |> json_response(200)

      assert account_request(browser, :delete, delete) |> json_response(200)
      refute CustomDomains.by_hostname("links.acme.com")
    end
  end

  test "public link endpoints answer any origin; the rest keep the allow list" do
    {_token, device} = device("Laptop", "home")
    {:ok, link} = Sharing.create_short_link(device, "https://example.com")

    assert public_get(link.code, "https://links.acme.com")
           |> get_resp_header("access-control-allow-origin") == ["*"]

    preflight =
      build_conn()
      |> put_req_header("origin", "https://links.acme.com")
      |> put_req_header("access-control-request-method", "POST")
      |> options("/api/v1/short_links/#{link.code}/unlock")

    assert preflight.status == 204
    assert get_resp_header(preflight, "access-control-allow-origin") == ["*"]

    listed =
      build_conn()
      |> put_req_header("origin", "https://links.acme.com")
      |> get("/api/v1/short_links")

    assert get_resp_header(listed, "access-control-allow-origin") == []
  end

  test "the domain routes need an account" do
    assert build_conn() |> get("/auth/custom_domains") |> json_response(401)
  end

  test "Cloudflare's hostname object becomes the stored status" do
    hostname =
      CustomHostnames.from_result(%{
        "id" => "abc",
        "status" => "pending",
        "verification_errors" => ["custom hostname does not CNAME to this zone."],
        "ownership_verification" => %{
          "type" => "txt",
          "name" => "_cf-custom-hostname.links.acme.com",
          "value" => "token"
        },
        "ssl" => %{
          "status" => "pending_validation",
          "validation_errors" => [%{"message" => "CAA record prevents issuance."}]
        }
      })

    assert hostname == %{
             id: "abc",
             status: "pending",
             ssl_status: "pending_validation",
             verification: %{
               "errors" => [
                 "custom hostname does not CNAME to this zone.",
                 "CAA record prevents issuance."
               ],
               "txt" => %{"name" => "_cf-custom-hostname.links.acme.com", "value" => "token"}
             }
           }
  end

  defp public_get(code, origin) do
    conn = build_conn()
    conn = if origin, do: put_req_header(conn, "origin", origin), else: conn
    get(conn, "/api/v1/short_links/#{code}")
  end

  defp team_with_device(owner \\ team_owner()) do
    browser = account(owner)
    {token, device} = device("Laptop", "home")
    account_request(browser, :post, "/auth/devices/current", token) |> json_response(200)
    %{owner: owner, browser: browser, device: device}
  end

  defp user(name, plan \\ "free"), do: Repo.insert!(%User{name: name, plan: plan})

  defp team_owner(name \\ "Acme", plan \\ "team") do
    owner = user("Owner", plan)
    {:ok, _team} = Teams.create(owner, name)
    owner
  end

  defp team_member(owner) do
    {team, "owner"} = Teams.membership(owner)
    member = user("Member")
    Repo.insert!(%Member{team_id: team.id, user_id: member.id, role: "member"})
    member
  end

  defp device(name, network) do
    {:ok, token, device} =
      Accounts.create_session(%{"id" => Ecto.UUID.generate(), "display_name" => name}, network)

    {token, device}
  end

  defp account(user) do
    token = Auth.issue_token("session", user.id)
    conn = build_conn() |> init_test_session(account_token: token) |> get("/auth/session")
    {conn, json_response(conn, 200)["csrf_token"]}
  end

  defp prepare({conn, csrf}) do
    conn
    |> recycle()
    |> put_private(:plug_skip_csrf_protection, false)
    |> put_req_header("origin", Auth.origin())
    |> put_req_header("x-csrf-token", csrf)
  end

  defp account_request(browser, method, path, body \\ %{})

  defp account_request(browser, :post, "/auth/devices/current" = path, device_token) do
    browser
    |> prepare()
    |> put_req_header("x-device-token", device_token)
    |> dispatch(@endpoint, :post, path, %{})
  end

  defp account_request(browser, method, path, body),
    do: browser |> prepare() |> dispatch(@endpoint, method, path, body)
end
