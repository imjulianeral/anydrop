defmodule Phemera.Audience.Visit do
  @moduledoc """
  One open of a short link, reduced to the coarse facts the dashboard counts.
  The raw address and user agent only live here long enough to classify the
  visit and hash the visitor; neither is stored.
  """

  @enforce_keys [:ip, :user_agent]
  defstruct [:ip, :user_agent, :referrer, :country, :utm_source, :utm_campaign]

  @type t :: %__MODULE__{
          ip: String.t(),
          user_agent: String.t(),
          referrer: String.t() | nil,
          country: String.t() | nil,
          utm_source: String.t() | nil,
          utm_campaign: String.t() | nil
        }

  @bot ~r/bot\b|bot\/|bot-|crawl|spider|slurp|facebookexternalhit|facebookcatalog|embedly|whatsapp\/|skypeuripreview|preview|headless|lighthouse|pagespeed|python|curl\/|wget\/|go-http-client|okhttp|axios\/|node-fetch|undici|java\/|libwww|scrapy|httpclient|uptime|monitor/i
  @tablet ~r/ipad|tablet|kindle|silk\/|playbook|android(?!.*mobile)/i
  @mobile ~r/mobi|iphone|ipod|android|windows phone|blackberry|opera mini/i

  @os [
    {"iOS", ~r/iphone|ipad|ipod|\bios\b/i},
    {"Android", ~r/android/i},
    {"Windows", ~r/windows/i},
    {"ChromeOS", ~r/\bcros\b/i},
    {"macOS", ~r/macintosh|mac os x/i},
    {"Linux", ~r/linux|x11/i}
  ]

  @aliases %{
    "t.co" => "x.com",
    "twitter.com" => "x.com",
    "lnkd.in" => "linkedin.com",
    "com.linkedin.android" => "linkedin.com",
    "youtu.be" => "youtube.com",
    "fb.me" => "facebook.com",
    "com.google.android.gm" => "mail.google.com",
    "com.google.android.googlequicksearchbox" => "google.com",
    "com.slack" => "slack.com",
    "org.telegram.messenger" => "telegram.org",
    "com.reddit.frontpage" => "reddit.com"
  }

  @subdomain ~r/^(?:www|m|l|lm|mobile|out)\./
  @max_label 64

  @spec bot?(t()) :: boolean()
  def bot?(%__MODULE__{user_agent: agent}), do: agent in [nil, ""] or agent =~ @bot

  @spec device(t()) :: String.t()
  def device(%__MODULE__{user_agent: agent}) do
    cond do
      agent =~ @tablet -> "tablet"
      agent =~ @mobile -> "mobile"
      true -> "desktop"
    end
  end

  @spec os(t()) :: String.t()
  def os(%__MODULE__{user_agent: agent}) do
    Enum.find_value(@os, "Other", fn {name, pattern} -> if agent =~ pattern, do: name end)
  end

  @doc "ISO country from Cloudflare, or `XX` when unknown."
  @spec country(t()) :: String.t()
  def country(%__MODULE__{country: country}) when is_binary(country) do
    code = country |> String.trim() |> String.upcase()
    if code =~ ~r/^[A-Z][A-Z0-9]$/, do: code, else: "XX"
  end

  def country(_visit), do: "XX"

  @doc """
  Where the visitor came from: the `utm_source` tag when the link carried one,
  else the referring site's host, else `direct`.
  """
  @spec source(t()) :: String.t()
  def source(%__MODULE__{utm_source: tag, referrer: referrer}) do
    label(tag) || referrer_host(referrer) || "direct"
  end

  @spec campaign(t()) :: String.t() | nil
  def campaign(%__MODULE__{utm_campaign: tag}), do: label(tag)

  defp referrer_host(referrer) when is_binary(referrer) do
    case URI.parse(String.trim(referrer)) do
      %URI{host: host} when is_binary(host) and host != "" ->
        host = host |> String.downcase() |> String.replace(@subdomain, "")
        Map.get(@aliases, host, host) |> String.slice(0, @max_label)

      _other ->
        nil
    end
  end

  defp referrer_host(_referrer), do: nil

  defp label(tag) when is_binary(tag) do
    case tag
         |> String.downcase()
         |> String.replace(~r/[^a-z0-9._ -]/u, "")
         |> String.trim()
         |> String.slice(0, @max_label) do
      "" -> nil
      label -> label
    end
  end

  defp label(_tag), do: nil
end
