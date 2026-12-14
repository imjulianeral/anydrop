defmodule PhemeraWeb.AuthController do
  use PhemeraWeb, :controller
  alias Phemera.Auth
  alias Phemera.Auth.Identity
  alias Phemera.Teams

  plug :require_session
       when action in [
              :update_profile,
              :rename_passkey,
              :reauthentication_options,
              :reauthenticate,
              :register,
              :verify_password
            ]

  plug :require_session,
       [recent: true]
       when action in [
              :registration_options,
              :delete_passkey,
              :unlink_oauth,
              :delete_account,
              :set_password,
              :delete_password
            ]

  def show(conn, _params) do
    session = current_session(conn)

    conn
    |> delete_session(:auth_error)
    |> delete_session(:auth_notice)
    |> delete_session(:auth_error_code)
    |> json(%{
      user: user_json(session),
      rp_id: Auth.rp_id(),
      csrf_token: get_csrf_token(),
      google_enabled: Auth.oauth_enabled?("google"),
      github_enabled: Auth.oauth_enabled?("github"),
      error: get_session(conn, :auth_error),
      error_code: get_session(conn, :auth_error_code),
      notice: get_session(conn, :auth_notice)
    })
  end

  def oauth(conn, params) do
    provider = conn.assigns.provider

    with {:ok, intent} <- Auth.oauth_intent(params["intent"]),
         {:ok, user_id} <- oauth_owner(conn, intent),
         true <- Auth.oauth_enabled?(provider),
         {:ok, %{url: url, session_params: session_params}} <-
           Auth.oauth_strategy(provider).authorize_url(Auth.oauth_config(provider, intent)) do
      conn
      |> store_challenge(provider, user_id, %{
        intent: intent,
        session_params: session_params,
        return_to: Auth.safe_return_to(params["return_to"])
      })
      |> json(%{url: url})
    else
      {:error, %Plug.Conn{} = conn} ->
        conn

      {:error, :invalid_intent} ->
        error(conn, :unprocessable_entity, "Unknown #{label(provider)} sign-in request.")

      _ ->
        error(
          conn,
          :service_unavailable,
          "#{label(provider)} sign-in is not configured or is temporarily unavailable."
        )
    end
  end

  def callback(conn, params) do
    provider = conn.assigns.provider
    challenge = get_session(conn, :auth_challenge)
    conn = delete_session(conn, :auth_challenge)

    with {:ok, user_id, %{intent: intent, session_params: session_params} = data} <-
           Auth.consume(challenge, provider),
         conn = assign(conn, :return_to, data[:return_to]),
         config =
           Keyword.put(Auth.oauth_config(provider, intent), :session_params, session_params),
         {:ok, %{user: claims}} <- Auth.oauth_strategy(provider).callback(config, params) do
      finish_oauth(conn, intent, user_id, claims)
    else
      _ -> oauth_failed(conn, :sign_in)
    end
  end

  def unlink_oauth(conn, _params) do
    provider = conn.assigns.provider

    case Auth.unlink_oauth(conn.assigns.current_user, provider) do
      {:ok, _} -> json(conn, %{ok: true})
      {:error, :last_sign_in_method} -> last_sign_in_method(conn)
      {:error, _} -> error(conn, :not_found, "No #{label(provider)} account is connected.")
    end
  end

  def logout(conn, _params) do
    Auth.revoke(get_session(conn, :account_token))
    Auth.revoke(get_session(conn, :auth_challenge))
    delete_csrf_token()
    conn |> clear_session() |> configure_session(drop: true) |> json(%{ok: true})
  end

  def update_profile(conn, params) do
    case Auth.rename_user(conn.assigns.current_user, params["name"]) do
      {:ok, _user} -> json(conn, %{ok: true})
      {:error, _} -> invalid_name(conn)
    end
  end

  def delete_account(conn, _params) do
    case Auth.delete_user(conn.assigns.current_user) do
      {:ok, _user} ->
        Auth.revoke(get_session(conn, :auth_challenge))
        delete_csrf_token()
        conn |> clear_session() |> configure_session(drop: true) |> json(%{ok: true})

      {:error, _reason} ->
        ControllerHelpers.error(
          conn,
          :service_unavailable,
          "We couldn't cancel your subscription, so your account wasn't deleted. Try again in a moment."
        )
    end
  end

  def signup_options(conn, params) do
    with {:ok, name} <- Auth.normalize_name(params["name"]),
         {:ok, authenticator} <- Auth.authenticator(params["authenticator"]) do
      {data, options} = Auth.signup_options(name, authenticator)
      conn |> store_challenge("signup", nil, data) |> json(options)
    else
      {:error, :invalid_name} -> invalid_name(conn)
      {:error, _} -> invalid_authenticator(conn)
    end
  end

  def signup(conn, params) do
    token = get_session(conn, :auth_challenge)
    conn = delete_session(conn, :auth_challenge)

    with {:ok, nil, data} <- Auth.consume(token, "signup"),
         {:ok, user} <- Auth.sign_up(params, data) do
      conn |> sign_in(user) |> json(%{ok: true})
    else
      _ -> invalid_passkey(conn)
    end
  end

  def authentication_options(conn, params) do
    case Auth.authenticator(params["authenticator"]) do
      {:ok, authenticator} ->
        {challenge, options} = Auth.authentication_options(authenticator)
        conn |> store_challenge("authenticate", nil, challenge) |> json(options)

      {:error, _} ->
        invalid_authenticator(conn)
    end
  end

  def authenticate(conn, params) do
    token = get_session(conn, :auth_challenge)
    conn = delete_session(conn, :auth_challenge)

    with {:ok, nil, challenge} <- Auth.consume(token, "authenticate"),
         {:ok, user} <- Auth.authenticate(params, challenge) do
      conn |> sign_in(user) |> json(%{ok: true})
    else
      {:error, :unknown_credential} ->
        conn
        |> put_status(:unprocessable_entity)
        |> json(%{
          error: "No account uses this passkey. Create an account first.",
          code: "unknown_credential",
          credential_id: params["id"]
        })

      _ ->
        invalid_passkey(conn)
    end
  end

  def email_signup(conn, params) do
    case Auth.email_sign_up(params, network(conn)) do
      {:ok, identity} ->
        pending = if identity, do: identity.id, else: Ecto.UUID.generate()
        conn |> put_session(:pending_email, pending) |> json(%{ok: true})

      {:error, %Ecto.Changeset{} = changeset} ->
        invalid_form(conn, changeset)

      {:error, :rate_limited} ->
        rate_limited(conn)
    end
  end

  def email_signin(conn, params) do
    case Auth.email_sign_in(params["email"], params["password"], network(conn)) do
      {:ok, user} ->
        conn |> sign_in(user) |> json(%{ok: true})

      {:error, :unconfirmed} ->
        error(
          conn,
          :forbidden,
          "Confirm your email first. We sent you a new link.",
          "email_unconfirmed"
        )

      {:error, :rate_limited} ->
        rate_limited(conn)

      {:error, :invalid_credentials} ->
        error(conn, :unauthorized, "Wrong email or password.", "invalid_credentials")
    end
  end

  def resend_confirmation(conn, params) do
    Auth.resend_confirmation(params["email"])
    json(conn, %{ok: true})
  end

  @doc """
  Confirms the address. The browser that asked for the account is signed in
  right away. Any other browser has to enter the sign-up's password first
  (`password_required`), so following a link you didn't ask for neither hands
  anyone a session nor switches on a password someone else chose.
  """
  def confirm_email(conn, params) do
    session = current_session(conn)
    pending = get_session(conn, :pending_email)

    proof = %{
      pending: pending,
      user_id: with({%{id: id}, _} <- session, do: id, else: (_ -> nil)),
      password: if(is_binary(params["password"]), do: params["password"])
    }

    case Auth.confirm_email(params["token"], proof) do
      {:ok, {user, identity}} ->
        signed_in? = match?({%{id: id}, _} when id == user.id, session)
        same_browser? = pending == identity.id

        conn =
          if same_browser? and not signed_in?,
            do: sign_in(conn, user),
            else: delete_session(conn, :pending_email)

        json(conn, %{ok: true, signed_in: signed_in? or same_browser?})

      {:error, :password_required} ->
        error(
          conn,
          :forbidden,
          "Enter the password you chose for this address to confirm it here.",
          "password_required"
        )

      {:error, :invalid_credentials} ->
        error(
          conn,
          :unauthorized,
          "That isn't the password for this sign-up. If you didn't start it, ignore this email, or sign up again.",
          "invalid_credentials"
        )

      {:error, :rate_limited} ->
        rate_limited(conn)

      {:error, _} ->
        invalid_link(conn)
    end
  end

  def request_password_reset(conn, params) do
    Auth.request_password_reset(params["email"], network(conn))
    json(conn, %{ok: true})
  end

  def reset_password(conn, params) do
    case Auth.reset_password(params["token"], params["password"]) do
      {:ok, user} -> conn |> sign_in(user) |> json(%{ok: true})
      {:error, %Ecto.Changeset{} = changeset} -> invalid_form(conn, changeset)
      {:error, _} -> invalid_link(conn)
    end
  end

  def set_password(conn, params) do
    user = conn.assigns.current_user

    case Auth.set_password(user, params) do
      {:ok, :updated} -> conn |> sign_in(user) |> json(%{ok: true, status: "updated"})
      {:ok, :confirmation_sent} -> json(conn, %{ok: true, status: "confirmation_sent"})
      {:error, %Ecto.Changeset{} = changeset} -> invalid_form(conn, changeset)
    end
  end

  def delete_password(conn, _params) do
    case Auth.remove_password(conn.assigns.current_user) do
      {:ok, _} -> json(conn, %{ok: true})
      {:error, :last_sign_in_method} -> last_sign_in_method(conn)
      {:error, _} -> error(conn, :not_found, "This account has no password.")
    end
  end

  def verify_password(conn, params) do
    case Auth.verify_password(conn.assigns.current_user, params["password"]) do
      :ok ->
        Auth.mark_authenticated(get_session(conn, :account_token))
        json(conn, %{ok: true})

      {:error, :rate_limited} ->
        rate_limited(conn)

      {:error, _} ->
        error(conn, :unauthorized, "Wrong password.", "invalid_credentials")
    end
  end

  def reauthentication_options(conn, _params) do
    user = conn.assigns.current_user

    case Auth.reauthentication_options(user) do
      {:ok, challenge, options} ->
        conn |> store_challenge("reauthenticate", user.id, challenge) |> json(options)

      {:error, :no_passkeys} ->
        error(conn, :conflict, "This account has no passkeys yet.", "no_passkeys")
    end
  end

  def reauthenticate(conn, params) do
    user = conn.assigns.current_user
    token = get_session(conn, :auth_challenge)
    conn = delete_session(conn, :auth_challenge)

    with {:ok, user_id, challenge} when user_id == user.id <-
           Auth.consume(token, "reauthenticate"),
         :ok <- Auth.reauthenticate(user, params, challenge) do
      Auth.mark_authenticated(get_session(conn, :account_token))
      json(conn, %{ok: true})
    else
      _ -> invalid_passkey(conn)
    end
  end

  def registration_options(conn, params) do
    user = conn.assigns.current_user

    case Auth.authenticator(params["authenticator"]) do
      {:ok, authenticator} ->
        {challenge, options} = Auth.registration_options(user, authenticator)

        conn
        |> store_challenge("register", user.id, %{
          challenge: challenge,
          authenticator: authenticator
        })
        |> json(options)

      {:error, _} ->
        invalid_authenticator(conn)
    end
  end

  def register(conn, params) do
    user = conn.assigns.current_user
    token = get_session(conn, :auth_challenge)
    conn = delete_session(conn, :auth_challenge)

    with {:ok, user_id, %{challenge: challenge, authenticator: authenticator}}
         when user_id == user.id <- Auth.consume(token, "register"),
         {:ok, passkey} <- Auth.register(user, params, challenge, authenticator) do
      json(conn, %{ok: true, passkey: passkey_json(passkey)})
    else
      _ -> invalid_passkey(conn)
    end
  end

  def rename_passkey(conn, %{"id" => id} = params) do
    case Auth.rename_passkey(conn.assigns.current_user, id, params["name"]) do
      {:ok, passkey} -> json(conn, %{ok: true, passkey: passkey_json(passkey)})
      {:error, :not_found} -> error(conn, :not_found, "Passkey not found.")
      {:error, _} -> invalid_name(conn)
    end
  end

  def delete_passkey(conn, %{"id" => id}) do
    case Auth.delete_passkey(conn.assigns.current_user, id) do
      {:ok, _} -> json(conn, %{ok: true})
      {:error, :last_sign_in_method} -> last_sign_in_method(conn)
      {:error, _} -> error(conn, :not_found, "Passkey not found.")
    end
  end

  defp finish_oauth(conn, :sign_in, nil, claims) do
    provider = conn.assigns.provider

    case Auth.oauth_sign_in(provider, claims) do
      {:ok, user} ->
        conn = sign_in(conn, user)

        if Auth.passkeys(user) == [],
          do: oauth_result(conn, :auth_notice, "Signed in with #{label(provider)}."),
          else: redirect(conn, external: Auth.origin() <> return_path(conn))

      {:error, :account_not_found} ->
        conn
        |> put_session(:auth_error_code, "account_not_found")
        |> oauth_result(
          :auth_error,
          "No account uses this #{label(provider)} account yet. Create an account first."
        )

      {:error, reason} ->
        oauth_failed(conn, :sign_in, reason)
    end
  end

  defp finish_oauth(conn, :sign_up, nil, claims) do
    provider = conn.assigns.provider

    case Auth.oauth_sign_up(provider, claims) do
      {:ok, user, :created} ->
        conn
        |> sign_in(user)
        |> oauth_result(:auth_notice, "Account created with #{label(provider)}.")

      {:ok, user, :existing} ->
        conn
        |> sign_in(user)
        |> oauth_result(:auth_notice, "You already have an account, so we signed you in.")

      {:error, reason} ->
        oauth_failed(conn, :sign_up, reason)
    end
  end

  defp finish_oauth(conn, intent, user_id, claims) do
    case current_session(conn) do
      {%{id: ^user_id} = user, _authenticated_at} -> finish_oauth_for(conn, intent, user, claims)
      _ -> oauth_result(conn, :auth_error, "Your session ended. Sign in again.")
    end
  end

  defp finish_oauth_for(conn, :link, user, claims) do
    provider = conn.assigns.provider

    case Auth.link_oauth(user, provider, claims) do
      {:ok, _identity} ->
        Auth.mark_authenticated(get_session(conn, :account_token))
        oauth_result(conn, :auth_notice, "#{label(provider)} account connected.")

      {:error, :identity_taken} ->
        oauth_result(
          conn,
          :auth_error,
          "That #{label(provider)} account already belongs to another Phemera account."
        )

      {:error, :already_linked} ->
        oauth_result(
          conn,
          :auth_error,
          "A different #{label(provider)} account is already connected."
        )

      {:error, reason} ->
        oauth_failed(conn, :sign_in, reason)
    end
  end

  defp finish_oauth_for(conn, :reauth, user, claims) do
    provider = conn.assigns.provider

    if Auth.oauth_matches?(user, provider, claims) do
      Auth.mark_authenticated(get_session(conn, :account_token))
      oauth_result(conn, :auth_notice, "Identity confirmed. You can continue.")
    else
      oauth_result(
        conn,
        :auth_error,
        "Use the #{label(provider)} account that is connected to Phemera."
      )
    end
  end

  defp oauth_failed(conn, flow, reason \\ nil)

  defp oauth_failed(conn, _flow, :unverified_email),
    do:
      oauth_result(
        conn,
        :auth_error,
        "Verify your primary email address with #{label(conn.assigns.provider)}, then try again."
      )

  defp oauth_failed(conn, flow, _reason) do
    action = if flow == :sign_up, do: "sign-up", else: "sign-in"

    oauth_result(
      conn,
      :auth_error,
      "#{label(conn.assigns.provider)} #{action} failed. Please try again."
    )
  end

  defp oauth_result(conn, key, message),
    do:
      conn |> put_session(key, message) |> redirect(external: Auth.origin() <> return_path(conn))

  defp return_path(conn), do: conn.assigns[:return_to] || "/"

  defp label("google"), do: "Google"
  defp label("github"), do: "GitHub"

  defp oauth_owner(_conn, intent) when intent in [:sign_in, :sign_up], do: {:ok, nil}

  defp oauth_owner(conn, intent) do
    case current_session(conn) do
      {user, authenticated_at} ->
        if intent == :reauth or Auth.recently_authenticated?(authenticated_at),
          do: {:ok, user.id},
          else: {:error, reauth_required(conn)}

      nil ->
        {:error, error(conn, :unauthorized, "Sign in first.", "unauthenticated")}
    end
  end

  defp sign_in(conn, user) do
    Auth.revoke(get_session(conn, :account_token))
    Auth.revoke(get_session(conn, :auth_challenge))
    delete_csrf_token()

    conn
    |> clear_session()
    |> configure_session(renew: true)
    |> put_session(:account_token, Auth.issue_token("session", user.id))
  end

  defp store_challenge(conn, kind, user_id, challenge) do
    Auth.revoke(get_session(conn, :auth_challenge))
    put_session(conn, :auth_challenge, Auth.issue_token(kind, user_id, challenge))
  end

  defp current_session(conn), do: Auth.session(get_session(conn, :account_token))

  defp network(conn), do: Phemera.Rooms.connecting_ip(conn)

  defp require_session(conn, options) do
    case current_session(conn) do
      {user, authenticated_at} ->
        if options[:recent] && not Auth.recently_authenticated?(authenticated_at) do
          conn |> reauth_required() |> halt()
        else
          assign(conn, :current_user, user)
        end

      nil ->
        conn |> error(:unauthorized, "Sign in first.", "unauthenticated") |> halt()
    end
  end

  defp error(conn, status, message, code \\ nil) do
    body = if code, do: %{error: message, code: code}, else: %{error: message}
    conn |> put_status(status) |> json(body)
  end

  defp reauth_required(conn),
    do: error(conn, :forbidden, "Confirm it's you to continue.", "reauth_required")

  defp last_sign_in_method(conn),
    do:
      error(
        conn,
        :conflict,
        "Add another way to sign in before removing this one.",
        "last_sign_in_method"
      )

  defp invalid_passkey(conn),
    do:
      error(
        conn,
        :unprocessable_entity,
        "Passkey verification failed or expired. Please try again."
      )

  defp invalid_link(conn),
    do:
      error(
        conn,
        :unprocessable_entity,
        "This link is invalid or has expired. Ask for a new one.",
        "invalid_link"
      )

  defp rate_limited(conn),
    do:
      error(
        conn,
        :too_many_requests,
        "Too many attempts. Wait a few minutes and try again.",
        "rate_limited"
      )

  defp invalid_form(conn, changeset) do
    {field, message} = Identity.first_error(changeset)
    conn |> put_status(:unprocessable_entity) |> json(%{error: message, field: field})
  end

  defp invalid_name(conn),
    do: error(conn, :unprocessable_entity, "Enter a name between 1 and 80 characters.")

  defp invalid_authenticator(conn),
    do: error(conn, :unprocessable_entity, "Choose a passkey app or a security key.")

  defp user_json(nil), do: nil

  defp user_json({user, authenticated_at}) do
    google = Auth.oauth_identity(user, "google")
    github = Auth.oauth_identity(user, "github")
    email = Auth.email_identity(user)

    %{
      id: user.id,
      name: user.name,
      email: user.email,
      webauthn_id: Base.url_encode64(user.id, padding: false),
      google: if(google, do: %{email: google.email, picture: google.picture}),
      github: if(github, do: %{email: github.email, picture: github.picture}),
      password: if(email, do: %{email: email.subject, confirmed: not is_nil(email.confirmed_at)}),
      passkeys: Enum.map(Auth.passkeys(user), &passkey_json/1),
      plan: user.plan,
      effective_plan: Phemera.Plans.scope(user).plan,
      team: Teams.summary_json(Teams.membership(user)),
      reauth_until: Auth.reauth_until(authenticated_at)
    }
  end

  defp passkey_json(passkey),
    do: %{
      id: passkey.id,
      name: passkey.name,
      backed_up: passkey.backed_up,
      transports: passkey.transports,
      created_at: passkey.inserted_at,
      last_used_at: passkey.last_used_at
    }
end
