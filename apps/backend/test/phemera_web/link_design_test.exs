defmodule PhemeraWeb.LinkDesignTest do
  use PhemeraWeb.ConnCase, async: true

  import Ecto.Query

  alias Phemera.Accounts
  alias Phemera.Auth
  alias Phemera.Auth.User
  alias Phemera.Repo
  alias Phemera.LinkDesigns.Design
  alias Phemera.ObjectStore
  alias Phemera.Sharing
  alias Phemera.Teams
  alias Phemera.Teams.Member

  @png <<0x89, "PNG", 0x0D, 0x0A, 0x1A, 0x0A, "image data">>

  setup do
    Plug.CSRFProtection.delete_csrf_token()
    :ok
  end

  test "a team starts with the default design and its owner saves title, background and color" do
    browser = account(team_owner())

    assert %{"design" => design, "access" => "owner", "limits" => limits} =
             account_request(browser, :get, "/auth/link_design") |> json_response(200)

    assert design == %{
             "title" => nil,
             "background" => "neuro-noise",
             "color" => "#47a6ff",
             "logo_url" => nil,
             "background_image_url" => nil
           }

    assert "image" in limits["backgrounds"]

    saved =
      account_request(browser, :put, "/auth/link_design", %{
        title: "  Acme drops  ",
        background: "warp",
        color: "#FF5500"
      })
      |> json_response(200)
      |> Map.fetch!("design")

    assert %{"title" => "Acme drops", "background" => "warp", "color" => "#ff5500"} = saved

    assert account_request(browser, :get, "/auth/link_design")
           |> json_response(200)
           |> Map.fetch!("design") ==
             saved
  end

  test "invalid settings are refused and leave the design alone" do
    browser = account(team_owner())
    valid = %{title: "Acme", background: "waves", color: "#123456"}
    account_request(browser, :put, "/auth/link_design", valid) |> json_response(200)

    for invalid <- [
          %{valid | title: String.duplicate("a", 61)},
          %{valid | background: "rainbow"},
          %{valid | background: "image"},
          %{valid | color: "red"},
          %{valid | color: "#12345"}
        ] do
      assert account_request(browser, :put, "/auth/link_design", invalid) |> json_response(422)
    end

    assert %{"title" => "Acme", "background" => "waves"} =
             account_request(browser, :get, "/auth/link_design")
             |> json_response(200)
             |> Map.fetch!("design")
  end

  test "logos are stored in the files bucket, served from it, and removed from it" do
    browser = account(team_owner())

    logo_url =
      upload(browser, "/auth/link_design/logo", @png)
      |> json_response(200)
      |> get_in(["design", "logo_url"])

    assert "/media/link-designs/" <> _rest = logo_url
    assert stored?(logo_url)

    served = get(build_conn(), logo_url)
    assert response(served, 200) == @png
    assert get_resp_header(served, "content-type") == ["image/png"]
    assert [cache] = get_resp_header(served, "cache-control")
    assert cache =~ "immutable"

    replaced_url =
      upload(browser, "/auth/link_design/logo", @png <> "v2")
      |> json_response(200)
      |> get_in(["design", "logo_url"])

    assert replaced_url != logo_url
    refute stored?(logo_url)

    assert account_request(browser, :delete, "/auth/link_design/logo")
           |> json_response(200)
           |> get_in(["design", "logo_url"]) == nil

    refute stored?(replaced_url)
    assert get(build_conn(), replaced_url) |> json_response(404)
  end

  test "the media route never serves anything but link page images" do
    :ok = ObjectStore.put("transfers/2026-09-29/secret/file.bin", "private", "image/png")
    assert get(build_conn(), "/media/transfers/2026-09-29/secret/file.bin") |> json_response(404)
    assert get(build_conn(), "/media/link-designs/../transfers/x") |> json_response(404)
  end

  test "only small raster images are accepted, whatever the declared type" do
    browser = account(team_owner())
    svg = ~s[<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>]

    assert upload(browser, "/auth/link_design/logo", svg, "image/png") |> json_response(415)
    assert upload(browser, "/auth/link_design/logo", "", "image/png") |> json_response(422)

    too_large = @png <> :binary.copy("x", 512 * 1024)
    assert upload(browser, "/auth/link_design/logo", too_large) |> json_response(413)

    assert upload(browser, "/auth/link_design/banner", @png) |> json_response(404)
  end

  test "a background image becomes the background, and removing it restores a shader" do
    browser = account(team_owner())
    jpeg = <<0xFF, 0xD8, 0xFF, 0xE0, "photo">>

    design =
      upload(browser, "/auth/link_design/background_image", jpeg, "image/jpeg")
      |> json_response(200)
      |> Map.fetch!("design")

    assert design["background"] == "image"
    assert is_binary(design["background_image_url"])

    assert %{"background" => "neuro-noise", "background_image_url" => nil} =
             account_request(browser, :delete, "/auth/link_design/background_image")
             |> json_response(200)
             |> Map.fetch!("design")
  end

  test "resetting returns to the default look" do
    browser = account(team_owner())

    account_request(browser, :put, "/auth/link_design", %{
      title: "Acme",
      background: "waves",
      color: "#123456"
    })

    assert %{"title" => nil, "background" => "neuro-noise"} =
             account_request(browser, :delete, "/auth/link_design")
             |> json_response(200)
             |> Map.fetch!("design")
  end

  test "members see the team's design but only the owner changes it" do
    owner = team_owner()
    member = team_member(owner)
    owner_browser = account(owner)
    member_browser = account(member)
    design = %{title: "Acme", background: "waves", color: "#123456"}

    account_request(owner_browser, :put, "/auth/link_design", design) |> json_response(200)

    assert %{"access" => "member", "design" => %{"title" => "Acme"}} =
             account_request(member_browser, :get, "/auth/link_design") |> json_response(200)

    assert %{"error" => "Only the team owner" <> _rest} =
             account_request(member_browser, :put, "/auth/link_design", %{design | title: "Mine"})
             |> json_response(403)

    assert upload(member_browser, "/auth/link_design/logo", @png) |> json_response(403)
    assert account_request(member_browser, :delete, "/auth/link_design") |> json_response(403)

    assert account_request(member_browser, :delete, "/auth/link_design/logo")
           |> json_response(403)
  end

  test "accounts without a team see the default design and can't change it" do
    browser = account(user("Solo"))

    assert %{"access" => "none", "design" => %{"title" => nil}} =
             account_request(browser, :get, "/auth/link_design") |> json_response(200)

    assert %{"error" => "Custom link pages are part of teams" <> _rest} =
             account_request(browser, :put, "/auth/link_design", %{
               title: "Solo",
               background: "waves",
               color: "#123456"
             })
             |> json_response(403)

    assert upload(browser, "/auth/link_design/logo", @png) |> json_response(403)
  end

  test "link pages from every team member's saved devices show the team's design" do
    owner = team_owner()
    member = team_member(owner)
    owner_browser = account(owner)
    member_browser = account(member)
    solo_browser = account(user("Solo"))
    {owner_token, owner_device} = device("Laptop", "home")
    {member_token, member_device} = device("Phone", "home")
    {solo_token, solo_device} = device("Solo", "home")
    {_token, unsaved} = device("Friend", "home")

    for {browser, token} <- [
          {owner_browser, owner_token},
          {member_browser, member_token},
          {solo_browser, solo_token}
        ] do
      account_request(browser, :post, "/auth/devices/current", token) |> json_response(200)
    end

    account_request(owner_browser, :put, "/auth/link_design", %{
      title: "Acme drops",
      background: "mesh-gradient",
      color: "#ff5500"
    })
    |> json_response(200)

    {:ok, from_owner} = Sharing.create_short_link(owner_device, "https://example.com")
    {:ok, from_member} = Sharing.create_short_link(member_device, "https://example.com")
    {:ok, from_solo} = Sharing.create_short_link(solo_device, "https://example.com")
    {:ok, plain} = Sharing.create_short_link(unsaved, "https://example.com")

    {:ok, locked} =
      Sharing.create_short_link(member_device, "https://example.com", %{
        "password" => "correct horse battery"
      })

    for link <- [from_owner, from_member] do
      assert %{"title" => "Acme drops", "background" => "mesh-gradient"} =
               short_link(link.code)["design"]
    end

    assert short_link(from_solo.code)["design"] == nil
    assert short_link(plain.code)["design"] == nil
    # The locked page carries the design before the password is entered.
    assert %{"title" => "Acme drops"} = short_link(locked.code)["design"]
  end

  test "deleting the team or its owner removes the design and its images" do
    for delete <- ["/auth/team", "/auth/account"] do
      owner = team_owner()
      team_id = team_id(owner)
      browser = account(owner)
      logo = upload(browser, "/auth/link_design/logo", @png) |> json_response(200)
      logo_url = get_in(logo, ["design", "logo_url"])

      background =
        upload(browser, "/auth/link_design/background_image", @png) |> json_response(200)

      background_url = get_in(background, ["design", "background_image_url"])

      assert account_request(browser, :delete, delete) |> json_response(200)
      refute Repo.get_by(Design, team_id: team_id)
      refute stored?(logo_url)
      refute stored?(background_url)
    end
  end

  test "resetting deletes the stored images" do
    browser = account(team_owner())

    logo_url =
      upload(browser, "/auth/link_design/logo", @png)
      |> json_response(200)
      |> get_in(["design", "logo_url"])

    account_request(browser, :delete, "/auth/link_design") |> json_response(200)
    refute stored?(logo_url)
  end

  test "the design routes need an account" do
    conn = get(build_conn(), "/auth/link_design")
    assert json_response(conn, 401)
  end

  defp short_link(code) do
    build_conn()
    |> get("/api/v1/short_links/#{code}")
    |> json_response(200)
    |> Map.fetch!("short_link")
  end

  defp user(name, plan \\ "free"), do: Repo.insert!(%User{name: name, plan: plan})

  defp team_owner do
    owner = user("Owner", "enterprise")
    {:ok, _team} = Teams.create(owner, "Acme")
    owner
  end

  defp team_id(owner) do
    Repo.one(from team in Phemera.Teams.Team, where: team.owner_id == ^owner.id, select: team.id)
  end

  defp stored?("/media/" <> key),
    do: match?({:ok, _path}, ObjectStore.local_file(key, ["link-designs"]))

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

  defp upload(browser, path, body, type \\ "image/png") do
    browser
    |> prepare()
    |> put_req_header("content-type", type)
    |> dispatch(@endpoint, :put, path, body)
  end
end
