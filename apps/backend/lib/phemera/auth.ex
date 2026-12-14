defmodule Phemera.Auth do
  import Ecto.Query
  alias Phemera.Accounts
  alias Phemera.Auth.{Authenticators, Identity, Passkey, Throttle, Token, User}
  alias Phemera.Mailer
  alias Phemera.Repo

  @session_seconds 7 * 24 * 60 * 60
  @challenge_seconds 300
  @reset_seconds 15 * 60
  @confirmation_seconds 24 * 60 * 60
  @throttle_seconds 15 * 60
  @sign_in_attempts 10
  @network_attempts 30
  @sign_ups_per_network 10
  @emails_per_address 3
  @reauth_seconds 10 * 60
  @max_name_bytes 80
  @max_picture_bytes 2048
  @transports ~w(ble cable hybrid internal nfc smart-card usb)
  @oauth_providers ~w(google github)

  def origin, do: Application.fetch_env!(:phemera, :auth)[:origin]

  @doc "Where operators open the backoffice, or nil when none is configured."
  def backoffice_origin, do: Application.fetch_env!(:phemera, :auth)[:backoffice_origin]

  @doc """
  The origins that may use the account session: the website, and the
  backoffice, which signs operators in on its own origin with its own cookie.
  """
  def origins, do: Enum.reject([origin(), backoffice_origin()], &is_nil/1)

  def rp_id, do: URI.parse(origin()).host

  @doc "The providers people can sign in with besides passkeys and passwords."
  def oauth_providers, do: @oauth_providers

  def oauth_enabled?(provider) when provider in @oauth_providers do
    credentials = oauth_credentials(provider)
    credentials[:client_id] not in [nil, ""] and credentials[:client_secret] not in [nil, ""]
  end

  def oauth_strategy("google"), do: Assent.Strategy.Google
  def oauth_strategy("github"), do: Assent.Strategy.Github

  @doc """
  Assent settings for Google OpenID Connect or GitHub OAuth. Everything
  except a plain sign-in shows the account chooser so the person confirms
  which account they mean.
  """
  def oauth_config(provider, intent \\ :sign_in) when provider in @oauth_providers do
    prompt = if intent == :sign_in, do: [], else: [prompt: "select_account"]

    provider
    |> oauth_credentials()
    |> Keyword.take([:client_id, :client_secret])
    |> Keyword.merge(
      redirect_uri: origin() <> "/auth/" <> provider <> "/callback",
      authorization_params: [scope: oauth_scope(provider)] ++ prompt,
      code_verifier: true,
      http_adapter: {Assent.HTTPAdapter.Httpc, [timeout: 10_000, connect_timeout: 5_000]}
    )
    |> Keyword.merge(oauth_nonce(provider))
  end

  defp oauth_credentials("google"), do: Application.fetch_env!(:phemera, :auth)[:google] || []
  defp oauth_credentials("github"), do: Application.fetch_env!(:phemera, :auth)[:github] || []

  defp oauth_scope("google"), do: "email profile"
  defp oauth_scope("github"), do: "user:email"

  defp oauth_nonce("google"), do: [nonce: Accounts.issue_token()]
  defp oauth_nonce("github"), do: []

  def oauth_intent("link"), do: {:ok, :link}
  def oauth_intent("reauth"), do: {:ok, :reauth}
  def oauth_intent("sign_up"), do: {:ok, :sign_up}
  def oauth_intent(intent) when intent in [nil, "sign_in"], do: {:ok, :sign_in}
  def oauth_intent(_intent), do: {:error, :invalid_intent}

  @doc """
  Signs in to the account that already uses this Google or GitHub identity.
  Returns `{:error, :account_not_found}` when nobody has created one yet.
  The provider's subject identifies the account; a matching email never
  merges accounts.
  """
  def oauth_sign_in(provider, claims) do
    with {:ok, claims} <- verified_claims(provider, claims) do
      case Repo.get_by(Identity, provider: provider, subject: claims.subject) do
        nil -> {:error, :account_not_found}
        identity -> {:ok, refresh_identity!(identity, claims)}
      end
    end
  end

  @doc """
  Creates an account for a Google or GitHub identity. If the identity
  already has an account, that account is returned as `{:ok, user, :existing}`.
  """
  def oauth_sign_up(provider, claims) do
    with {:ok, claims} <- verified_claims(provider, claims) do
      Repo.transaction(fn ->
        case Repo.get_by(Identity, provider: provider, subject: claims.subject) do
          nil ->
            user = Repo.insert!(%User{name: claims.name, email: claims.email})
            insert_identity!(user, provider, claims)
            {user, :created}

          identity ->
            {refresh_identity!(identity, claims), :existing}
        end
      end)
      |> case do
        {:ok, {user, status}} -> {:ok, user, status}
        error -> error
      end
    end
  end

  defp refresh_identity!(identity, claims) do
    identity
    |> Ecto.Changeset.change(email: claims.email, picture: claims.picture)
    |> Repo.update!()

    Repo.get!(User, identity.user_id)
  end

  @doc """
  Connects a Google or GitHub account to an existing account, e.g. one
  created with a passkey.
  """
  def link_oauth(user, provider, claims) do
    with {:ok, claims} <- verified_claims(provider, claims) do
      Repo.transaction(fn ->
        lock_user!(user)

        case {oauth_identity(user, provider),
              Repo.get_by(Identity, provider: provider, subject: claims.subject)} do
          {nil, nil} ->
            identity = insert_identity!(user, provider, claims)

            if is_nil(user.email),
              do: user |> Ecto.Changeset.change(email: claims.email) |> Repo.update!()

            identity

          {%Identity{subject: subject} = identity, _} when subject == claims.subject ->
            identity

          {%Identity{}, _} ->
            Repo.rollback(:already_linked)

          {nil, %Identity{}} ->
            Repo.rollback(:identity_taken)
        end
      end)
    end
  end

  @doc "True when the verified claims belong to this user's linked account at the provider."
  def oauth_matches?(user, provider, claims) do
    case {verified_claims(provider, claims), oauth_identity(user, provider)} do
      {{:ok, %{subject: subject}}, %Identity{subject: subject}} -> true
      _ -> false
    end
  end

  def unlink_oauth(user, provider) when provider in @oauth_providers do
    Repo.transaction(fn ->
      lock_user!(user)

      cond do
        is_nil(oauth_identity(user, provider)) ->
          Repo.rollback(:not_found)

        sign_in_method_count(user) <= 1 ->
          Repo.rollback(:last_sign_in_method)

        true ->
          Repo.delete_all(
            from i in Identity, where: i.user_id == ^user.id and i.provider == ^provider
          )
      end
    end)
  end

  def oauth_identity(user, provider) when provider in @oauth_providers,
    do: Repo.one(from i in Identity, where: i.user_id == ^user.id and i.provider == ^provider)

  defp verified_claims(provider, %{"sub" => sub} = claims) when is_integer(sub) and sub > 0,
    do: verified_claims(provider, %{claims | "sub" => Integer.to_string(sub)})

  defp verified_claims(
         provider,
         %{"sub" => sub, "email" => email, "email_verified" => true} = claims
       )
       when provider in @oauth_providers and is_binary(sub) and sub != "" and is_binary(email) and
              email != "" do
    {:ok,
     %{
       subject: sub,
       email: email,
       name: sign_up_name(claims["name"] || claims["preferred_username"], email),
       picture: provider_picture(provider, claims["picture"])
     }}
  end

  defp verified_claims(_provider, _claims), do: {:error, :unverified_email}

  defp provider_picture(provider, url)
       when is_binary(url) and byte_size(url) <= @max_picture_bytes do
    case URI.parse(url) do
      %URI{scheme: "https", host: host} when is_binary(host) ->
        if picture_host?(provider, host), do: url

      _ ->
        nil
    end
  end

  defp provider_picture(_provider, _url), do: nil

  defp picture_host?("google", host), do: String.ends_with?(host, ".googleusercontent.com")
  defp picture_host?("github", host), do: host == "avatars.githubusercontent.com"

  defp insert_identity!(user, provider, claims),
    do:
      Repo.insert!(%Identity{
        user_id: user.id,
        provider: provider,
        subject: claims.subject,
        email: claims.email,
        picture: claims.picture
      })

  @doc """
  A path on this site to return to after Google or GitHub sign-in, or nil. Only
  same-site paths pass, so a crafted link can't bounce people elsewhere.
  """
  def safe_return_to("/" <> rest = path) when byte_size(path) <= 512 do
    uri = URI.parse(path)

    if not String.starts_with?(rest, "/") and is_nil(uri.scheme) and is_nil(uri.host) and
         String.printable?(path) and not String.contains?(path, ["\\", "\n", "\r"]),
       do: path
  end

  def safe_return_to(_path), do: nil

  def normalize_name(name) when is_binary(name) do
    case String.trim(name) do
      "" -> {:error, :invalid_name}
      name when byte_size(name) > @max_name_bytes -> {:error, :invalid_name}
      name -> {:ok, name}
    end
  end

  def normalize_name(_name), do: {:error, :invalid_name}

  def rename_user(user, name) do
    with {:ok, name} <- normalize_name(name) do
      user |> Ecto.Changeset.change(name: name) |> Repo.update()
    end
  end

  @doc """
  Deletes the account with its identities, passkeys and sessions. Fails,
  keeping the account, if its Creem subscriptions can't be cancelled.
  """
  def delete_user(user) do
    images = Phemera.LinkDesigns.object_keys(owner_id: user.id)
    hostnames = Phemera.CustomDomains.cloudflare_ids(owner_id: user.id)

    with :ok <- Phemera.Billing.cancel_for_deletion(user),
         {:ok, user} <- Repo.delete(user) do
      Phemera.LinkDesigns.delete_objects(images)
      Phemera.CustomDomains.delete_hostnames(hostnames)
      {:ok, user}
    end
  end

  def issue_token(kind, user_id \\ nil, data \\ nil) do
    now = DateTime.utc_now()
    Repo.delete_all(from t in Token, where: t.expires_at <= ^now)
    token = Accounts.issue_token()
    ttl = token_seconds(kind)

    Repo.insert!(%Token{
      id: Accounts.digest(token),
      kind: kind,
      user_id: user_id,
      data: if(is_nil(data), do: nil, else: :erlang.term_to_binary(data)),
      authenticated_at: if(kind == "session", do: now),
      expires_at: DateTime.add(now, ttl)
    })

    token
  end

  @doc "Returns the signed-in user and when they last proved who they are."
  def session(token) when is_binary(token) do
    now = DateTime.utc_now()

    Repo.one(
      from t in Token,
        join: u in User,
        on: u.id == t.user_id,
        where: t.id == ^Accounts.digest(token) and t.kind == "session" and t.expires_at > ^now,
        select: {u, coalesce(t.authenticated_at, t.inserted_at)}
    )
  end

  def session(_token), do: nil

  @doc "Records a fresh verification (step-up) for an existing session."
  def mark_authenticated(token) when is_binary(token) do
    Repo.update_all(
      from(t in Token, where: t.id == ^Accounts.digest(token) and t.kind == "session"),
      set: [authenticated_at: DateTime.utc_now()]
    )
  end

  def reauth_until(authenticated_at), do: DateTime.add(authenticated_at, @reauth_seconds)

  def recently_authenticated?(authenticated_at),
    do: DateTime.compare(reauth_until(authenticated_at), DateTime.utc_now()) == :gt

  def revoke(token) when is_binary(token),
    do: Repo.delete_all(from t in Token, where: t.id == ^Accounts.digest(token))

  def revoke(_token), do: :ok

  def consume(token, kind) when is_binary(token) do
    now = DateTime.utc_now()

    case Repo.delete_all(
           from t in Token,
             where: t.id == ^Accounts.digest(token) and t.kind == ^kind and t.expires_at > ^now,
             select: t
         ) do
      {1, [record]} -> {:ok, record.user_id, :erlang.binary_to_term(record.data, [:safe])}
      _ -> {:error, :expired_challenge}
    end
  end

  def consume(_token, _kind), do: {:error, :expired_challenge}

  @doc "True while a token of this kind could still be consumed."
  def live?(token, kind) when is_binary(token) do
    Repo.exists?(
      from t in Token,
        where:
          t.id == ^Accounts.digest(token) and t.kind == ^kind and
            t.expires_at > ^DateTime.utc_now()
    )
  end

  def live?(_token, _kind), do: false

  defp token_seconds("session"), do: @session_seconds
  defp token_seconds("confirm_email"), do: @confirmation_seconds
  defp token_seconds("reset_password"), do: @reset_seconds
  defp token_seconds(_challenge), do: @challenge_seconds

  @doc "The address and password this account signs in with, if it has them."
  def email_identity(user),
    do: Repo.one(from i in Identity, where: i.user_id == ^user.id and i.provider == "email")

  @doc """
  Starts an account for an email address and password, and emails a link to
  confirm the address. Nobody can sign in until the link is followed.

  The answer is `:ok` whether or not the address already has an account, so
  the form can't be used to find out who is registered. Someone who already
  has an account is emailed a reminder instead.
  """
  def email_sign_up(attrs, network) do
    with :ok <- Throttle.hit("sign_up:" <> network, @sign_ups_per_network, @throttle_seconds),
         {:ok, claim} <- registration(attrs) do
      new_user = fn ->
        Repo.insert!(%User{name: sign_up_name(attrs["name"], claim.email), email: claim.email})
      end

      case claim_email(claim, new_user) do
        {:ok, {:created, identity}} ->
          deliver_confirmation(identity)
          {:ok, identity}

        {:ok, {:existing, identity}} ->
          deliver_account_exists(identity)
          {:ok, nil}
      end
    end
  end

  @doc """
  Signs in with an email address and password. A wrong address and a wrong
  password give the same answer in the same time.
  """
  def email_sign_in(email, password, network) do
    email = normalized_email(email)

    with :ok <- Throttle.hit("password:" <> network, @network_attempts, @throttle_seconds),
         :ok <- Throttle.hit("sign_in:" <> email, @sign_in_attempts, @throttle_seconds) do
      identity = Repo.get_by(Identity, provider: "email", subject: email)

      cond do
        not Identity.valid_password?(identity, password) ->
          {:error, :invalid_credentials}

        is_nil(identity.confirmed_at) ->
          deliver_confirmation(identity)
          {:error, :unconfirmed}

        true ->
          Throttle.reset("sign_in:" <> email)
          {:ok, Repo.get!(User, identity.user_id)}
      end
    end
  end

  @doc "Emails a new confirmation link if the address is still waiting for one."
  def resend_confirmation(email) do
    case Repo.get_by(Identity, provider: "email", subject: normalized_email(email)) do
      %Identity{confirmed_at: nil} = identity -> deliver_confirmation(identity)
      _other -> :ok
    end

    :ok
  end

  @doc """
  Confirms an address with the emailed token, which works once. Returns the
  account and its email sign-in.

  Following the link proves the address, not who chose the password waiting
  on it: anyone can start a sign-up for any address, and a newer one replaces
  an unconfirmed older one. So the link only confirms for someone who already
  holds that sign-up: the browser that started it (`:pending`, the identity
  id it keeps in its session), a session of the account it belongs to
  (`:user_id`), or anyone who enters its password (`:password`). Anyone else
  gets `{:error, :password_required}` and the link keeps working.
  """
  def confirm_email(token, proof \\ %{}) do
    with :ok <- throttle_confirmation(token, proof[:password]) do
      Repo.transaction(fn ->
        with {:ok, user_id, %{identity_id: id, email: email}} <- consume(token, "confirm_email"),
             %Identity{user_id: ^user_id, provider: "email", subject: ^email} = identity <-
               Repo.get(Identity, id) do
          case confirmation_proof(identity, proof) do
            :ok -> :ok
            {:error, reason} -> Repo.rollback(reason)
          end

          identity =
            if identity.confirmed_at,
              do: identity,
              else: identity |> Identity.confirm_changeset() |> Repo.update!()

          user = Repo.get!(User, user_id)

          user =
            if is_nil(user.email),
              do: user |> Ecto.Changeset.change(email: email) |> Repo.update!(),
              else: user

          {user, identity}
        else
          _ -> Repo.rollback(:invalid_link)
        end
      end)
    end
  end

  defp confirmation_proof(identity, proof) do
    cond do
      identity.id == proof[:pending] -> :ok
      identity.user_id == proof[:user_id] -> :ok
      proof[:password] in [nil, ""] -> {:error, :password_required}
      Identity.valid_password?(identity, proof[:password]) -> :ok
      true -> {:error, :invalid_credentials}
    end
  end

  defp throttle_confirmation(token, password)
       when is_binary(token) and is_binary(password) and password != "",
       do: Throttle.hit("confirm:" <> token, @sign_in_attempts, @throttle_seconds)

  defp throttle_confirmation(_token, _password), do: :ok

  @doc "Emails a reset link if the address has an account. Always answers `:ok`."
  def request_password_reset(email, network) do
    with :ok <- Throttle.hit("reset:" <> network, @network_attempts, @throttle_seconds),
         %Identity{} = identity <-
           Repo.get_by(Identity, provider: "email", subject: normalized_email(email)),
         :ok <- email_allowed(identity) do
      token = issue_token("reset_password", identity.user_id, link_data(identity))
      url = origin() <> "/reset-password#" <> token
      Mailer.deliver_later(Mailer.Emails.reset_password(identity.subject, url))
    end

    :ok
  end

  @doc """
  Sets a new password with the emailed token. Following the link proves the
  address, so it is confirmed too. Every session and pending link of the
  account ends, which signs out anyone who knew the old password.
  """
  def reset_password(token, password) do
    with true <- live?(token, "reset_password") || {:error, :invalid_link},
         {:ok, changes} <- hashed_password(password) do
      Repo.transaction(fn ->
        with {:ok, user_id, %{identity_id: id, email: email}} <-
               consume(token, "reset_password"),
             %Identity{user_id: ^user_id, provider: "email", subject: ^email} = identity <-
               Repo.get(Identity, id) do
          identity
          |> Ecto.Changeset.change(changes)
          |> Ecto.Changeset.change(confirmed_at: identity.confirmed_at || DateTime.utc_now())
          |> Repo.update!()

          revoke_all(user_id)
          Throttle.reset("sign_in:" <> email)
          Repo.get!(User, user_id)
        else
          _ -> Repo.rollback(:invalid_link)
        end
      end)
    end
  end

  @doc """
  Sets or changes the signed-in account's password and ends its other
  sessions. An account without an email sign-in gets one for `attrs["email"]`,
  or for its Google or GitHub address, which the provider has already
  verified. Any other address has to be confirmed by email first.

  Returns `{:ok, :updated}`, or `{:ok, :confirmation_sent}` when the address
  still needs confirming.
  """
  def set_password(user, attrs) do
    case email_identity(user) do
      %Identity{} = identity ->
        with {:ok, changes} <- hashed_password(attrs["password"]) do
          identity |> Ecto.Changeset.change(changes) |> Repo.update!()
          revoke_all(user.id)
          {:ok, :updated}
        end

      nil ->
        add_email_sign_in(user, attrs)
    end
  end

  defp add_email_sign_in(user, attrs) do
    verified_emails = provider_emails(user)

    attrs =
      if attrs["email"] in [nil, ""],
        do: Map.put(attrs, "email", List.first(verified_emails)),
        else: attrs

    with {:ok, claim} <- registration(attrs) do
      verified? = claim.email in verified_emails

      case claim_email(claim, fn -> lock_user!(user) && user end, verified?) do
        {:ok, {:created, %Identity{confirmed_at: nil} = identity}} ->
          deliver_confirmation(identity)
          {:ok, :confirmation_sent}

        {:ok, {:created, _identity}} ->
          {:ok, :updated}

        {:ok, {:existing, identity}} ->
          deliver_account_exists(identity)
          {:ok, :confirmation_sent}
      end
    end
  end

  @doc "Removes the password unless it is the account's last way to sign in."
  def remove_password(user) do
    Repo.transaction(fn ->
      lock_user!(user)

      case email_identity(user) do
        nil ->
          Repo.rollback(:not_found)

        %Identity{confirmed_at: confirmed_at} = identity ->
          if not is_nil(confirmed_at) and sign_in_method_count(user) <= 1,
            do: Repo.rollback(:last_sign_in_method),
            else: Repo.delete!(identity)
      end
    end)
  end

  @doc "Checks the signed-in person's own password, for step-up verification."
  def verify_password(user, password) do
    with :ok <- Throttle.hit("reauth:" <> user.id, @sign_in_attempts, @throttle_seconds) do
      case email_identity(user) do
        %Identity{confirmed_at: %DateTime{}} = identity ->
          if Identity.valid_password?(identity, password),
            do: Throttle.reset("reauth:" <> user.id),
            else: {:error, :invalid_credentials}

        _other ->
          Identity.valid_password?(nil, password)
          {:error, :invalid_credentials}
      end
    end
  end

  defp claim_email(claim, owner, verified? \\ false) do
    Repo.transaction(fn ->
      existing =
        Repo.one(
          from i in Identity,
            where: i.provider == "email" and i.subject == ^claim.email,
            lock: "FOR UPDATE"
        )

      case existing do
        %Identity{confirmed_at: %DateTime{}} = identity ->
          {:existing, identity}

        other ->
          if other, do: release_claim(other)

          {:created,
           Repo.insert!(%Identity{
             user_id: owner.().id,
             provider: "email",
             subject: claim.email,
             email: claim.email,
             hashed_password: claim.hashed_password,
             confirmed_at: if(verified?, do: DateTime.utc_now())
           })}
      end
    end)
  end

  defp release_claim(identity) do
    Repo.delete!(identity)
    user = Repo.get!(User, identity.user_id)
    if sign_in_method_count(user) == 0, do: Repo.delete!(user)
  end

  defp registration(attrs) do
    %Identity{}
    |> Identity.email_changeset(attrs)
    |> Identity.password_changeset(attrs)
    |> Ecto.Changeset.apply_action(:insert)
  end

  defp sign_up_name(name, email) do
    case normalize_name(name) do
      {:ok, name} -> name
      {:error, _} -> email |> String.split("@") |> hd() |> String.slice(0, @max_name_bytes)
    end
  end

  defp provider_emails(user) do
    for provider <- @oauth_providers,
        %Identity{email: email} when is_binary(email) <- [oauth_identity(user, provider)],
        do: normalized_email(email)
  end

  defp hashed_password(password) do
    %Identity{}
    |> Identity.password_changeset(%{"password" => password})
    |> Ecto.Changeset.apply_action(:update)
    |> case do
      {:ok, %Identity{hashed_password: hash}} -> {:ok, [hashed_password: hash]}
      {:error, changeset} -> {:error, changeset}
    end
  end

  defp deliver_confirmation(identity) do
    with :ok <- email_allowed(identity) do
      token = issue_token("confirm_email", identity.user_id, link_data(identity))
      url = origin() <> "/confirm-email#" <> token
      Mailer.deliver_later(Mailer.Emails.confirm_email(identity.subject, url))
    end

    :ok
  end

  defp deliver_account_exists(identity) do
    with :ok <- email_allowed(identity) do
      Mailer.deliver_later(Mailer.Emails.account_exists(identity.subject, origin()))
    end

    :ok
  end

  defp email_allowed(identity),
    do: Throttle.hit("email:" <> identity.subject, @emails_per_address, @throttle_seconds)

  defp link_data(identity), do: %{identity_id: identity.id, email: identity.subject}

  defp revoke_all(user_id), do: Repo.delete_all(from t in Token, where: t.user_id == ^user_id)

  defp normalized_email(email) when is_binary(email),
    do: email |> String.trim() |> String.downcase() |> String.slice(0, 320)

  defp normalized_email(_email), do: ""

  @doc """
  Parses the authenticator the person picked: a passkey stored in an app or on a
  phone (`"app"`), or a hardware security key such as a YubiKey (`"security_key"`).
  """
  def authenticator("security_key"), do: {:ok, :security_key}
  def authenticator(method) when method in [nil, "app"], do: {:ok, :app}
  def authenticator(_method), do: {:error, :invalid_authenticator}

  def passkeys(user),
    do: Repo.all(from p in Passkey, where: p.user_id == ^user.id, order_by: p.inserted_at)

  def rename_passkey(user, id, name) do
    with {:ok, name} <- normalize_name(name),
         %Passkey{} = passkey <- Repo.get_by(Passkey, id: id, user_id: user.id) do
      passkey |> Ecto.Changeset.change(name: name) |> Repo.update()
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  @doc "Removes a passkey unless it is the account's last way to sign in."
  def delete_passkey(user, id) do
    Repo.transaction(fn ->
      lock_user!(user)

      cond do
        not Repo.exists?(from p in Passkey, where: p.user_id == ^user.id and p.id == ^id) ->
          Repo.rollback(:not_found)

        sign_in_method_count(user) <= 1 ->
          Repo.rollback(:last_sign_in_method)

        true ->
          Repo.delete_all(from p in Passkey, where: p.user_id == ^user.id and p.id == ^id)
      end
    end)
  end

  def registration_options(user, authenticator \\ :app) do
    challenge = Wax.new_registration_challenge(wax_options())

    options = %{
      challenge: encode(challenge.bytes),
      rp: %{id: challenge.rp_id, name: "Phemera"},
      user: %{id: encode(user.id), name: user.email || user.name, displayName: user.name},
      pubKeyCredParams: [%{type: "public-key", alg: -7}, %{type: "public-key", alg: -257}],
      timeout: @challenge_seconds * 1000,
      attestation: "none",
      hints: hints(authenticator),
      authenticatorSelection:
        Map.merge(
          %{residentKey: "required", requireResidentKey: true, userVerification: "required"},
          attachment(authenticator)
        ),
      excludeCredentials: credential_descriptors(passkeys_for(user.id))
    }

    {challenge, options}
  end

  def signup_options(name, authenticator) do
    user = %User{id: Ecto.UUID.generate(), name: name}
    {challenge, options} = registration_options(user, authenticator)

    {%{challenge: challenge, authenticator: authenticator, user_id: user.id, name: name}, options}
  end

  def sign_up(params, %{challenge: challenge, user_id: user_id, name: name} = data) do
    Repo.transaction(fn ->
      user = Repo.insert!(%User{id: user_id, name: name})

      case register(user, params, challenge, data[:authenticator] || :app) do
        {:ok, _passkey} -> user
        {:error, reason} -> Repo.rollback(reason)
      end
    end)
  end

  def sign_up(_params, _data), do: {:error, :invalid_passkey}

  def authentication_options(authenticator \\ :app) do
    challenge = Wax.new_authentication_challenge(wax_options())

    {challenge,
     %{
       challenge: encode(challenge.bytes),
       rpId: challenge.rp_id,
       userVerification: "required",
       hints: hints(authenticator),
       timeout: @challenge_seconds * 1000
     }}
  end

  @doc """
  Step-up options restricted to the signed-in user's own passkeys, so the
  browser can go straight to the right authenticator without asking.
  """
  def reauthentication_options(user) do
    case passkeys_for(user.id) do
      [] ->
        {:error, :no_passkeys}

      passkeys ->
        challenge = Wax.new_authentication_challenge(wax_options())

        {:ok, challenge,
         %{
           challenge: encode(challenge.bytes),
           rpId: challenge.rp_id,
           userVerification: "required",
           allowCredentials: credential_descriptors(passkeys),
           timeout: @challenge_seconds * 1000
         }}
    end
  end

  def register(user, params, challenge, authenticator \\ :app) do
    with %{"type" => "public-key", "id" => id, "response" => response} <- params,
         {:ok, attestation} <- decode(response["attestationObject"]),
         {:ok, client_data} <- decode(response["clientDataJSON"]),
         true <- same_origin?(client_data),
         {:ok, {data, _attestation}} <- Wax.register(attestation, client_data, challenge),
         credential = data.attested_credential_data,
         true <- id == encode(credential.credential_id),
         true <- credential.credential_public_key[3] in [-7, -257] do
      aaguid = aaguid(data)
      transports = transports(response["transports"])

      %Passkey{
        id: id,
        user_id: user.id,
        name: Authenticators.name(aaguid, authenticator, transports),
        aaguid: aaguid,
        transports: transports,
        backed_up: data.flag_credential_backed_up == true,
        sign_count: data.sign_count,
        public_key: :erlang.term_to_binary(credential.credential_public_key)
      }
      |> Ecto.Changeset.change()
      |> Ecto.Changeset.unique_constraint(:id, name: :passkeys_pkey)
      |> Repo.insert()
      |> case do
        {:ok, passkey} -> {:ok, passkey}
        {:error, _changeset} -> {:error, :invalid_passkey}
      end
    else
      _ -> {:error, :invalid_passkey}
    end
  rescue
    _error in [ArgumentError, FunctionClauseError, MatchError, CaseClauseError, KeyError] ->
      {:error, :invalid_passkey}
  end

  @doc """
  Verifies a passkey assertion. Returns `{:error, :unknown_credential}` when the
  passkey no longer exists here, so the browser can forget it.
  """
  def authenticate(params, challenge) do
    with %{"type" => "public-key", "id" => id} when is_binary(id) <- params,
         %Passkey{} = passkey <- Repo.get(Passkey, id) do
      verify_assertion(passkey, params, challenge)
    else
      nil -> {:error, :unknown_credential}
      _ -> {:error, :invalid_passkey}
    end
  end

  @doc "Verifies a step-up assertion made with one of the signed-in user's own passkeys."
  def reauthenticate(user, params, challenge) do
    case authenticate(params, challenge) do
      {:ok, %User{id: id}} when id == user.id -> :ok
      _ -> {:error, :invalid_passkey}
    end
  end

  defp verify_assertion(passkey, %{"response" => response} = params, challenge) do
    id = params["id"]

    with {:ok, handle} <- decode(response["userHandle"]),
         true <- handle == passkey.user_id,
         {:ok, auth_data} <- decode(response["authenticatorData"]),
         {:ok, signature} <- decode(response["signature"]),
         {:ok, client_data} <- decode(response["clientDataJSON"]),
         true <- same_origin?(client_data),
         {:ok, data} <-
           Wax.authenticate(id, auth_data, signature, client_data, challenge, [
             {id, :erlang.binary_to_term(passkey.public_key, [:safe])}
           ]),
         true <-
           (passkey.sign_count == 0 and data.sign_count == 0) or
             data.sign_count > passkey.sign_count,
         {1, _} <-
           Repo.update_all(
             from(p in Passkey, where: p.id == ^id and p.sign_count == ^passkey.sign_count),
             set: [
               sign_count: data.sign_count,
               backed_up: data.flag_credential_backed_up == true,
               last_used_at: DateTime.utc_now(),
               updated_at: DateTime.utc_now()
             ]
           ) do
      {:ok, Repo.get!(User, passkey.user_id)}
    else
      _ -> {:error, :invalid_passkey}
    end
  rescue
    _error in [ArgumentError, FunctionClauseError, MatchError, CaseClauseError, KeyError] ->
      {:error, :invalid_passkey}
  end

  defp verify_assertion(_passkey, _params, _challenge), do: {:error, :invalid_passkey}

  defp sign_in_method_count(user) do
    Repo.aggregate(from(p in Passkey, where: p.user_id == ^user.id), :count) +
      Repo.aggregate(
        from(i in Identity,
          where: i.user_id == ^user.id,
          where: i.provider != "email" or not is_nil(i.confirmed_at)
        ),
        :count
      )
  end

  defp lock_user!(user),
    do: Repo.one!(from u in User, where: u.id == ^user.id, lock: "FOR UPDATE", select: u.id)

  defp passkeys_for(user_id),
    do: Repo.all(from p in Passkey, where: p.user_id == ^user_id, select: [:id, :transports])

  defp credential_descriptors(passkeys),
    do:
      Enum.map(passkeys, fn
        %{transports: []} = passkey -> %{id: passkey.id, type: "public-key"}
        passkey -> %{id: passkey.id, type: "public-key", transports: passkey.transports}
      end)

  defp hints(:security_key), do: ["security-key"]
  defp hints(:app), do: ["client-device", "hybrid"]

  defp attachment(:security_key), do: %{authenticatorAttachment: "cross-platform"}
  defp attachment(:app), do: %{}

  defp aaguid(data) do
    case Wax.AuthenticatorData.get_aaguid(data) do
      <<_::128>> = aaguid -> Ecto.UUID.load!(aaguid)
      _ -> nil
    end
  end

  defp transports(list) when is_list(list),
    do: list |> Enum.filter(&(&1 in @transports)) |> Enum.uniq()

  defp transports(_list), do: []

  defp wax_options,
    do: [
      origin: origins(),
      rp_id: rp_id(),
      user_verification: "required",
      timeout: @challenge_seconds,
      trusted_attestation_types: [:none]
    ]

  defp encode(bytes), do: Base.url_encode64(bytes, padding: false)

  defp same_origin?(client_data) do
    case Jason.decode(client_data) do
      {:ok, data} when is_map(data) -> Map.get(data, "crossOrigin", false) == false
      _ -> false
    end
  end

  defp decode(value) when is_binary(value) and byte_size(value) <= 32_768,
    do: Base.url_decode64(value, padding: false)

  defp decode(_value), do: :error
end
