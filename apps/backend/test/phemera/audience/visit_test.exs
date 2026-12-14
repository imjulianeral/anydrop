defmodule Phemera.Audience.VisitTest do
  use ExUnit.Case, async: true

  alias Phemera.Audience.Visit

  @iphone "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
  @instagram "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 334.0.4.32.98"
  @pixel "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Mobile Safari/537.36"
  @galaxy_tab "Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36"
  @mac "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
  @windows "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0 Safari/537.36"

  defp visit(fields),
    do: struct!(Visit, Keyword.merge([ip: "203.0.113.1", user_agent: @iphone], fields))

  test "link previews, crawlers and scripts are bots; in-app browsers are people" do
    for agent <- [
          "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
          "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
          "Twitterbot/1.0",
          "WhatsApp/2.23.20.0",
          "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
          "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
          "Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/125.0 Safari/537.36",
          "curl/8.4.0",
          "python-requests/2.31",
          ""
        ] do
      assert Visit.bot?(visit(user_agent: agent)), agent
    end

    for agent <- [@iphone, @instagram, @pixel, @galaxy_tab, @mac, @windows] do
      refute Visit.bot?(visit(user_agent: agent)), agent
    end
  end

  test "device class and OS" do
    assert {"mobile", "iOS"} = {Visit.device(visit([])), Visit.os(visit([]))}
    assert {"mobile", "Android"} = classify(@pixel)
    assert {"tablet", "Android"} = classify(@galaxy_tab)
    assert {"desktop", "macOS"} = classify(@mac)
    assert {"desktop", "Windows"} = classify(@windows)
  end

  test "source prefers the utm tag, then the referrer host, then direct" do
    assert Visit.source(visit(utm_source: " Newsletter ", referrer: "https://t.co/x")) ==
             "newsletter"

    assert Visit.source(visit(referrer: "https://l.instagram.com/?u=abc")) == "instagram.com"
    assert Visit.source(visit(referrer: "https://www.google.com/")) == "google.com"
    assert Visit.source(visit(referrer: "https://t.co/abc")) == "x.com"
    assert Visit.source(visit(referrer: "android-app://com.linkedin.android/")) == "linkedin.com"
    assert Visit.source(visit(referrer: "not a url")) == "direct"
    assert Visit.source(visit([])) == "direct"
  end

  test "campaign tags are folded, and countries fall back to XX" do
    assert Visit.campaign(visit(utm_campaign: "Spring_Launch <2026>")) == "spring_launch 2026"
    assert Visit.campaign(visit(utm_campaign: "  ")) == nil
    assert Visit.country(visit(country: "de")) == "DE"
    assert Visit.country(visit(country: "T1")) == "T1"
    assert Visit.country(visit(country: "Germany")) == "XX"
    assert Visit.country(visit([])) == "XX"
  end

  defp classify(agent),
    do: {Visit.device(visit(user_agent: agent)), Visit.os(visit(user_agent: agent))}
end
