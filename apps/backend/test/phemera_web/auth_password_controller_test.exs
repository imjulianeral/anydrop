defmodule PhemeraWeb.AuthPasswordControllerTest do
  use PhemeraWeb.ConnCase, async: true
  import Ecto.Query

  alias Phemera.Auth
  alias Phemera.Auth.Token
  alias Phemera.Repo

  @password "correct horse battery"

  setup do
    Plug.CSRFProtection.delete_csrf_token()
    conn = get(build_conn(), "/auth/session")
    %{browser: conn, csrf: json_response(conn, 200)["csrf_token"]}
  end

  test "the browser that signed up is signed in by the confirmation link", %{
    browser: conn,
    csrf: csrf
  } do
    signed_up = sign_up(conn, csrf, "Ada@Example.com")
    assert json_response(signed_up, 200) == %{"ok" => true}
    refute get_session(signed_up, :account_token)
    token = emailed_token()

    assert request(signed_up, csrf, :post, "/auth/email/signin", credentials("ada@example.com"))
           |> json_response(403)
           |> Map.fetch!("code") == "email_unconfirmed"

    confirmed = request(signed_up, csrf, :post, "/auth/email/confirmation", %{"token" => token})
    assert json_response(confirmed, 200) == %{"ok" => true, "signed_in" => true}

    {confirmed, csrf, user} = refresh(confirmed)
    assert user["email"] == "ada@example.com"
    assert user["password"] == %{"email" => "ada@example.com", "confirmed" => true}

    assert request(confirmed, csrf, :post, "/auth/email/confirmation", %{"token" => token})
           |> json_response(422)
           |> Map.fetch!("code") == "invalid_link"
  end

  test "another browser confirms the address without being signed in", %{
    browser: conn,
    csrf: csrf
  } do
    sign_up(conn, csrf, "ada@example.com")
    token = emailed_token()
    other = get(build_conn(), "/auth/session")
    other_csrf = json_response(other, 200)["csrf_token"]

    refused = request(other, other_csrf, :post, "/auth/email/confirmation", %{"token" => token})
    assert json_response(refused, 403)["code"] == "password_required"

    wrong =
      request(other, other_csrf, :post, "/auth/email/confirmation", %{
        "token" => token,
        "password" => "not the right password"
      })

    assert json_response(wrong, 401)["code"] == "invalid_credentials"

    confirmed =
      request(other, other_csrf, :post, "/auth/email/confirmation", %{
        "token" => token,
        "password" => @password
      })

    assert json_response(confirmed, 200) == %{"ok" => true, "signed_in" => false}
    refute get_session(confirmed, :account_token)

    signed_in =
      request(confirmed, other_csrf, :post, "/auth/email/signin", credentials("ada@example.com"))

    assert json_response(signed_in, 200) == %{"ok" => true}
    assert {%{email: "ada@example.com"}, _} = Auth.session(get_session(signed_in, :account_token))
  end

  test "a later sign-up for a pending address can't ride on the owner's confirmation", %{
    browser: victim,
    csrf: victim_csrf
  } do
    attacker_password = "attacker battery staple"
    victim = sign_up(victim, victim_csrf, "victim@example.com")
    victim_link = emailed_token()

    attacker = get(build_conn(), "/auth/session")
    attacker_csrf = json_response(attacker, 200)["csrf_token"]

    attacker =
      request(attacker, attacker_csrf, :post, "/auth/email/signup", %{
        "email" => "victim@example.com",
        "password" => attacker_password
      })

    attacker_link = emailed_token()

    first =
      request(victim, victim_csrf, :post, "/auth/email/confirmation", %{"token" => victim_link})

    assert json_response(first, 422)["code"] == "invalid_link"

    second =
      request(first, victim_csrf, :post, "/auth/email/confirmation", %{"token" => attacker_link})

    assert json_response(second, 403)["code"] == "password_required"

    with_own_password =
      request(second, victim_csrf, :post, "/auth/email/confirmation", %{
        "token" => attacker_link,
        "password" => @password
      })

    assert json_response(with_own_password, 401)["code"] == "invalid_credentials"

    assert request(attacker, attacker_csrf, :post, "/auth/email/signin", %{
             "email" => "victim@example.com",
             "password" => attacker_password
           })
           |> json_response(403)
           |> Map.fetch!("code") == "email_unconfirmed"
  end

  test "sign-up answers the same for a registered address and names the invalid field", %{
    browser: conn,
    csrf: csrf
  } do
    account(conn, csrf, "ada@example.com")

    again = sign_up(conn, csrf, "ada@example.com")
    assert json_response(again, 200) == %{"ok" => true}
    assert get_session(again, :pending_email) =~ ~r/^[0-9a-f-]{36}$/

    assert request(conn, csrf, :post, "/auth/email/signup", %{
             "email" => "ada@example.com",
             "password" => "short"
           })
           |> json_response(422) == %{
             "error" => "Use at least 12 characters.",
             "field" => "password"
           }

    assert request(conn, csrf, :post, "/auth/email/signup", %{"email" => "nope"})
           |> json_response(422)
           |> Map.fetch!("field") == "email"
  end

  test "wrong credentials are refused alike, then rate limited", %{browser: conn, csrf: csrf} do
    account(conn, csrf, "ada@example.com")

    for email <- ["ada@example.com", "nobody@example.com"] do
      assert request(conn, csrf, :post, "/auth/email/signin", %{
               "email" => email,
               "password" => "not the password"
             })
             |> json_response(401) == %{
               "error" => "Wrong email or password.",
               "code" => "invalid_credentials"
             }
    end

    for _attempt <- 1..9 do
      request(conn, csrf, :post, "/auth/email/signin", %{
        "email" => "ada@example.com",
        "password" => "not the password"
      })
    end

    assert request(conn, csrf, :post, "/auth/email/signin", credentials("ada@example.com"))
           |> json_response(429)
           |> Map.fetch!("code") == "rate_limited"
  end

  test "a reset link signs in with the new password and ends older sessions", %{
    browser: conn,
    csrf: csrf
  } do
    signed_in = account(conn, csrf, "ada@example.com")
    old_session = get_session(signed_in, :account_token)

    for email <- ["ada@example.com", "nobody@example.com"] do
      assert request(conn, csrf, :post, "/auth/password/reset/request", %{"email" => email})
             |> json_response(200) == %{"ok" => true}
    end

    token = emailed_token()
    refute_received {:email, _email}

    assert request(conn, csrf, :post, "/auth/password/reset", %{
             "token" => token,
             "password" => "short"
           })
           |> json_response(422)
           |> Map.fetch!("field") == "password"

    reset =
      request(conn, csrf, :post, "/auth/password/reset", %{
        "token" => token,
        "password" => "a brand new password"
      })

    assert json_response(reset, 200) == %{"ok" => true}
    refute Auth.session(old_session)
    assert {%{email: "ada@example.com"}, _} = Auth.session(get_session(reset, :account_token))

    assert request(conn, csrf, :post, "/auth/password/reset", %{
             "token" => token,
             "password" => "yet another password"
           })
           |> json_response(422)
           |> Map.fetch!("code") == "invalid_link"
  end

  test "changing or removing the password needs a recent check of the current one", %{
    browser: conn,
    csrf: csrf
  } do
    signed_in = account(conn, csrf, "ada@example.com")
    session = get_session(signed_in, :account_token)

    {signed_in, csrf, _user} = refresh(signed_in)

    Repo.update_all(from(t in Token, where: t.kind == "session"),
      set: [authenticated_at: DateTime.add(DateTime.utc_now(), -3600)]
    )

    change = %{"password" => "a brand new password"}

    assert request(signed_in, csrf, :put, "/auth/password", change)
           |> json_response(403)
           |> Map.fetch!("code") == "reauth_required"

    assert request(signed_in, csrf, :post, "/auth/password/verify", %{"password" => "wrong one"})
           |> json_response(401)

    assert request(signed_in, csrf, :post, "/auth/password/verify", %{"password" => @password})
           |> json_response(200)

    changed = request(signed_in, csrf, :put, "/auth/password", change)
    assert json_response(changed, 200) == %{"ok" => true, "status" => "updated"}
    refute Auth.session(session)
    assert Auth.session(get_session(changed, :account_token))

    {changed, csrf, _user} = refresh(changed)

    assert request(changed, csrf, :delete, "/auth/password")
           |> json_response(409)
           |> Map.fetch!("code") == "last_sign_in_method"
  end

  test "guests can't verify, set or remove a password", %{browser: conn, csrf: csrf} do
    assert request(conn, csrf, :post, "/auth/password/verify", %{"password" => @password})
           |> json_response(401)

    assert request(conn, csrf, :put, "/auth/password", %{"password" => @password})
           |> json_response(401)

    assert request(conn, csrf, :delete, "/auth/password") |> json_response(401)
  end

  defp credentials(email), do: %{"email" => email, "password" => @password}

  defp sign_up(conn, csrf, email),
    do: request(conn, csrf, :post, "/auth/email/signup", credentials(email))

  defp account(conn, csrf, email) do
    signed_up = sign_up(conn, csrf, email)

    confirmed =
      request(signed_up, csrf, :post, "/auth/email/confirmation", %{"token" => emailed_token()})

    assert json_response(confirmed, 200)["signed_in"]
    confirmed
  end

  defp refresh(conn) do
    conn = conn |> recycle() |> get("/auth/session")
    body = json_response(conn, 200)
    {conn, body["csrf_token"], body["user"]}
  end

  defp emailed_token do
    assert_received {:email, email}
    [_, token] = Regex.run(~r/#([0-9a-f]{64})\s/, email.text_body)
    token
  end

  defp request(conn, csrf, method, path, body \\ %{}) do
    conn =
      conn
      |> recycle()
      |> put_private(:plug_skip_csrf_protection, false)
      |> put_req_header("origin", Auth.origin())
      |> put_req_header("x-csrf-token", csrf)

    dispatch(conn, @endpoint, method, path, body)
  end
end
