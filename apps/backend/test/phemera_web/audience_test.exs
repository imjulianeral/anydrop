defmodule PhemeraWeb.AudienceTest do
  use PhemeraWeb.ConnCase, async: true

  import Ecto.Query

  alias Phemera.Accounts
  alias Phemera.Audience
  alias Phemera.Repo
  alias Phemera.Sharing

  @iphone "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
  @mac "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"

  setup do
    {:ok, token, device} =
      Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "audience-test")

    {:ok, link} = Sharing.create_short_link(device, "https://example.com")
    %{token: token, link: link}
  end

  test "opens are counted by country, source, device and campaign, with bots kept apart",
       %{token: token, link: link} do
    open = fn ip, agent ->
      build_conn()
      |> put_req_header("cf-connecting-ip", ip)
      |> put_req_header("cf-ipcountry", "DE")
      |> put_req_header("user-agent", agent)
      |> put_req_header("referer", "https://l.instagram.com/")
      |> get("/s/#{link.code}?utm_campaign=Spring")
      |> redirected_to()
    end

    open.("203.0.113.1", @iphone)
    open.("203.0.113.1", @iphone)
    open.("203.0.113.2", @mac)
    open.("203.0.113.3", "facebookexternalhit/1.1")

    audience =
      build_conn()
      |> put_req_header("x-device-token", token)
      |> get("/auth/dashboard?days=7")
      |> json_response(200)
      |> Map.fetch!("audience")

    assert [%{"kind" => "url", "opens" => 3, "bots" => 1, "visitors" => 2}] = audience["daily"]

    assert [%{"code" => code, "opens" => 3, "visitors" => 2, "previous_opens" => 0}] =
             audience["links"]

    assert code == link.code

    breakdown = Map.new(audience["breakdown"], &{{&1["dimension"], &1["value"]}, &1["count"]})
    assert breakdown[{"country", "DE"}] == 3
    assert breakdown[{"source", "instagram.com"}] == 3
    assert breakdown[{"campaign", "spring"}] == 3
    assert breakdown[{"device", "mobile"}] == 2
    assert breakdown[{"device", "desktop"}] == 1
    assert breakdown[{"os", "iOS"}] == 2
    assert Enum.sum(for {{"hour", _value}, count} <- breakdown, do: count) == 3
  end

  test "the web app's forwarded referrer wins over its own Referer header", %{link: link} do
    build_conn()
    |> put_req_header("user-agent", @iphone)
    |> put_req_header("referer", "https://app.example/s/#{link.code}")
    |> get("/api/v1/short_links/#{link.code}?ref=https://www.linkedin.com/feed")
    |> json_response(200)

    assert sources(link.code) == [{"linkedin.com", 1}]
  end

  test "no address, user agent or referrer URL is stored", %{link: link} do
    build_conn()
    |> put_req_header("cf-connecting-ip", "198.51.100.7")
    |> put_req_header("user-agent", @iphone)
    |> put_req_header("referer", "https://news.example/story?id=secret")
    |> get("/s/#{link.code}")

    stored =
      Repo.all(from(row in "link_audience_daily", select: row.value)) ++
        Repo.all(from(row in "link_visitors", select: row.scope))

    refute Enum.any?(stored, &(&1 =~ ~r/198\.51|Mozilla|secret|story/))

    assert [<<_hash::binary-size(16)>>, _owner] =
             Repo.all(from(row in "link_visitors", select: row.visitor))
  end

  test "pruning forgets visitor hashes and salts from finished days" do
    yesterday = Date.add(Date.utc_today(), -1)
    Repo.insert_all("link_visitors", [%{day: yesterday, scope: "link:OLD", visitor: <<1>>}])
    Repo.insert_all("visitor_salts", [%{day: yesterday, salt: <<2>>}])

    :ok = Audience.prune()

    assert Repo.all(from(row in "link_visitors", where: row.day < ^Date.utc_today(), select: 1)) ==
             []

    assert Repo.all(from(row in "visitor_salts", where: row.day < ^Date.utc_today(), select: 1)) ==
             []
  end

  defp sources(code) do
    Repo.all(
      from(row in "link_audience_daily",
        where: row.code == ^code and row.dimension == "source",
        select: {row.value, row.count}
      )
    )
  end
end
