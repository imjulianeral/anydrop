import Config

unwrap_redacted = fn
  nil ->
    nil

  "{" <> _ = encoded ->
    case Jason.decode(encoded) do
      {:ok, %{"_tag" => "Redacted", "value" => value}} when is_binary(value) -> value
      _ -> encoded
    end

  value ->
    value
end

if System.get_env("PHX_SERVER") in ~w(true 1) do
  config :phemera, PhemeraWeb.Endpoint, server: true
end

if config_env() == :prod do
  database_url =
    System.get_env("DATABASE_URL")
    |> unwrap_redacted.()
    |> then(fn value ->
      if is_binary(value) and String.match?(value, ~r/^postgres(?:ql)?:\/\//i) do
        value
      else
        raise "DATABASE_URL must be a PostgreSQL URL"
      end
    end)

  secret_key_base =
    System.get_env("SECRET_KEY_BASE")
    |> unwrap_redacted.()
    |> then(fn
      value when is_binary(value) and byte_size(value) >= 64 -> value
      _ -> raise "SECRET_KEY_BASE must contain at least 64 bytes"
    end)

  config :phemera, Phemera.Repo,
    url: database_url,
    pool_size: String.to_integer(System.get_env("POOL_SIZE") || "10"),
    socket_options: if(System.get_env("ECTO_IPV6") in ~w(true 1), do: [:inet6], else: [])

  config :phemera, PhemeraWeb.Endpoint,
    http: [ip: {0, 0, 0, 0}, port: String.to_integer(System.get_env("PORT") || "8080")],
    secret_key_base: secret_key_base,
    check_origin: false,
    server: true
end

r2 = %{
  access_key_id: unwrap_redacted.(System.get_env("R2_ACCESS_KEY_ID")),
  secret_access_key: unwrap_redacted.(System.get_env("R2_SECRET_ACCESS_KEY")),
  bucket: System.get_env("R2_BUCKET"),
  endpoint: System.get_env("R2_ENDPOINT"),
  region: System.get_env("R2_REGION", "auto")
}

creem_api_key = unwrap_redacted.(System.get_env("CREEM_API_KEY"))

alchemy_dev? = System.get_env("ALCHEMY_DEV") in ~w(true 1)

if config_env() == :prod and not alchemy_dev? do
  for key <- [:access_key_id, :secret_access_key, :bucket, :endpoint] do
    unless is_binary(r2[key]) and r2[key] != "" do
      raise "R2_#{key |> Atom.to_string() |> String.upcase()} is required in production"
    end
  end

  unless is_binary(creem_api_key) and creem_api_key != "" do
    raise "CREEM_API_KEY is required in production"
  end
end

config :phemera,
  allowed_origins: System.get_env("ALLOWED_ORIGINS", ""),
  expire_secret: unwrap_redacted.(System.get_env("EXPIRE_SECRET")),
  r2: r2,
  cloudflare:
    if(config_env() == :test,
      do: %{},
      else: %{
        api_token: unwrap_redacted.(System.get_env("CLOUDFLARE_API_TOKEN")),
        zone_id: System.get_env("CLOUDFLARE_ZONE_ID"),
        zone_name: System.get_env("CLOUDFLARE_ZONE_NAME"),
        target: System.get_env("CUSTOM_DOMAIN_TARGET")
      }
    ),
  creem:
    if(config_env() == :test,
      do: %{},
      else: %{
        api_key: creem_api_key,
        api_url: System.get_env("CREEM_API_URL"),
        products:
          case System.get_env("CREEM_PRODUCTS") do
            products when products in [nil, ""] -> %{}
            products -> Jason.decode!(products)
          end
      }
    ),
  billing_secret: unwrap_redacted.(System.get_env("BILLING_SECRET")),
  web_risk: %{api_key: unwrap_redacted.(System.get_env("WEB_RISK_API_KEY"))},
  malware_bazaar: %{auth_key: unwrap_redacted.(System.get_env("MALWARE_BAZAAR_AUTH_KEY"))}

auth_origin = System.get_env("AUTH_ORIGIN", "http://localhost:3000") |> URI.decode()
auth_uri = URI.parse(auth_origin)
google_client_id = System.get_env("GOOGLE_CLIENT_ID") |> unwrap_redacted.()
github_client_id = System.get_env("GITHUB_CLIENT_ID") |> unwrap_redacted.()

if config_env() == :prod and not alchemy_dev? and
     (google_client_id not in [nil, ""] or github_client_id not in [nil, ""]) and
     auth_uri.scheme != "https" do
  raise "Set AUTH_ORIGIN to the HTTPS website origin before enabling Google or GitHub sign-in in production"
end

unless auth_uri.scheme in ["http", "https"] and is_binary(auth_uri.host) and
         auth_uri.path in [nil, ""] and is_nil(auth_uri.query) and
         is_nil(auth_uri.fragment) and is_nil(auth_uri.userinfo) and
         (auth_uri.scheme == "https" or auth_uri.host in ["localhost", "127.0.0.1"]) do
  raise "AUTH_ORIGIN must be an HTTPS origin (HTTP is allowed on localhost) without a trailing slash"
end

backoffice_origin =
  case System.get_env("BACKOFFICE_ORIGIN", "") |> URI.decode() do
    "" -> if config_env() == :prod, do: nil, else: "http://localhost:3002"
    origin -> origin
  end

if backoffice_origin do
  backoffice_uri = URI.parse(backoffice_origin)

  unless backoffice_uri.scheme in ["http", "https"] and is_binary(backoffice_uri.host) and
           backoffice_uri.path in [nil, ""] and is_nil(backoffice_uri.query) and
           is_nil(backoffice_uri.fragment) and is_nil(backoffice_uri.userinfo) and
           (backoffice_uri.scheme == "https" or backoffice_uri.host in ["localhost", "127.0.0.1"]) do
    raise "BACKOFFICE_ORIGIN must be an HTTPS origin (HTTP is allowed on localhost) without a trailing slash"
  end
end

config :phemera, :auth,
  origin: auth_origin,
  backoffice_origin: backoffice_origin,
  google: [
    client_id: google_client_id,
    client_secret: System.get_env("GOOGLE_CLIENT_SECRET") |> unwrap_redacted.()
  ],
  github: [
    client_id: github_client_id,
    client_secret: System.get_env("GITHUB_CLIENT_SECRET") |> unwrap_redacted.()
  ]

env_present = fn name ->
  case System.get_env(name) |> unwrap_redacted.() do
    value when value in [nil, ""] -> nil
    value -> value
  end
end

mail_from = env_present.("MAIL_FROM")

mail_address =
  case mail_from &&
         Regex.run(~r/^\s*(?:(.+?)\s*<([^<>\s]+@[^<>\s]+)>|([^<>\s]+@[^<>\s]+))\s*$/u, mail_from) do
    nil -> nil
    [_, name, address] -> {name, address}
    [_, "", "", address] -> {"Phemera", address}
  end

if mail_from && is_nil(mail_address) do
  raise ~s(MAIL_FROM must be an address like "Phemera <no-reply@example.com>")
end

if mail_address, do: config(:phemera, :mail_from, mail_address)

if config_env() == :prod do
  mail_endpoint = env_present.("MAIL_ENDPOINT")
  mail_secret = env_present.("MAIL_SECRET")

  if mail_address && mail_endpoint && mail_secret do
    config :phemera, Phemera.Mailer,
      adapter: Phemera.Mailer.CloudflareAdapter,
      endpoint: mail_endpoint,
      secret: mail_secret
  else
    config :phemera, Phemera.Mailer, adapter: Swoosh.Adapters.Logger, log_full_email: true
  end
end

config :phoenix, :filter_parameters, [
  "password",
  "token",
  "grant",
  "secret",
  "code",
  "state",
  "clientDataJSON",
  "attestationObject",
  "signature"
]
