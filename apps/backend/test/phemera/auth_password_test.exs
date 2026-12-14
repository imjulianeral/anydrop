defmodule Phemera.AuthPasswordTest do
  use Phemera.DataCase, async: true
  import Swoosh.TestAssertions

  alias Phemera.Auth
  alias Phemera.Auth.{Identity, Throttle, Token, User}
  alias Phemera.PasskeyFixture, as: Key
  alias Phemera.Retention

  @network "203.0.113.7"
  @password "correct horse battery"

  test "an address signs in only after its emailed link is followed" do
    assert {:ok, %Identity{confirmed_at: nil} = identity} =
             Auth.email_sign_up(sign_up("Ada@Example.com", %{"name" => "Ada"}), @network)

    assert identity.subject == "ada@example.com"
    assert identity.hashed_password =~ "$argon2id$"
    assert %User{name: "Ada", email: "ada@example.com"} = Repo.get!(User, identity.user_id)
    token = emailed_token("Confirm your email for Phemera")

    assert {:error, :unconfirmed} = Auth.email_sign_in("ada@example.com", @password, @network)
    resent = emailed_token("Confirm your email for Phemera")

    proof = %{pending: identity.id}
    assert {:ok, {user, %Identity{confirmed_at: %DateTime{}}}} = Auth.confirm_email(token, proof)
    assert {:error, :invalid_link} = Auth.confirm_email(token, proof)
    assert {:ok, {^user, _identity}} = Auth.confirm_email(resent, proof)
    assert {:ok, ^user} = Auth.email_sign_in(" ADA@example.com ", @password, @network)
  end

  test "sign-up rejects bad addresses and short passwords without creating anything" do
    for attrs <- [
          sign_up("not-an-address"),
          sign_up("ada@example.com", %{"password" => "too short"}),
          sign_up("ada@example.com", %{"password" => String.duplicate("a", 129)}),
          sign_up("ada@example.com", %{"password" => %{"nested" => "value"}}),
          %{}
        ] do
      assert {:error, %Ecto.Changeset{} = changeset} = Auth.email_sign_up(attrs, @network)
      assert {field, message} = Identity.first_error(changeset)
      assert field in [:email, :password] and is_binary(message)
    end

    assert Repo.aggregate(User, :count) == 0
    assert_no_email_sent()
  end

  test "signing up with a registered address changes nothing and tells its owner" do
    user = confirmed_user("ada@example.com")

    assert {:ok, nil} =
             Auth.email_sign_up(
               sign_up("ada@example.com", %{"password" => "another long password"}),
               @network
             )

    assert_email_sent(subject: "You already have a Phemera account")
    assert {:ok, ^user} = Auth.email_sign_in("ada@example.com", @password, @network)

    assert {:error, :invalid_credentials} =
             Auth.email_sign_in("ada@example.com", "another long password", @network)
  end

  test "an unconfirmed claim on an address gives way to the next one" do
    {:ok, squatter} = Auth.email_sign_up(sign_up("ada@example.com"), @network)
    stale = emailed_token("Confirm your email for Phemera")

    {:ok, owner} =
      Auth.email_sign_up(
        sign_up("ada@example.com", %{"password" => "the real owner's password"}),
        @network
      )

    refute Repo.get(User, squatter.user_id)
    assert {:error, :invalid_link} = Auth.confirm_email(stale, %{pending: squatter.id})

    assert {:ok, {user, _identity}} =
             Auth.confirm_email(emailed_token("Confirm your email for Phemera"), %{
               pending: owner.id
             })

    assert user.id == owner.user_id

    assert {:error, :invalid_credentials} =
             Auth.email_sign_in("ada@example.com", @password, @network)
  end

  test "a link opened elsewhere confirms only with the sign-up's own password" do
    {:ok, victim} = Auth.email_sign_up(sign_up("ada@example.com"), @network)
    _victim_link = emailed_token("Confirm your email for Phemera")

    {:ok, _attacker} =
      Auth.email_sign_up(
        sign_up("ada@example.com", %{"password" => "attacker battery staple"}),
        @network
      )

    link = emailed_token("Confirm your email for Phemera")

    assert {:error, :password_required} = Auth.confirm_email(link, %{pending: victim.id})

    assert {:error, :invalid_credentials} =
             Auth.confirm_email(link, %{pending: victim.id, password: @password})

    assert {:error, :unconfirmed} =
             Auth.email_sign_in("ada@example.com", "attacker battery staple", @network)

    assert {:ok, {_user, %Identity{confirmed_at: %DateTime{}}}} =
             Auth.confirm_email(link, %{password: "attacker battery staple"})
  end

  test "an unconfirmed address on an account with a passkey never takes the account with it" do
    user = passkey_user()

    assert {:ok, :confirmation_sent} =
             Auth.set_password(user, %{"email" => "ada@example.com", "password" => @password})

    assert %Identity{confirmed_at: nil} = Auth.email_identity(user)

    {:ok, _other} = Auth.email_sign_up(sign_up("ada@example.com"), @network)

    assert Repo.get(User, user.id)
    refute Auth.email_identity(user)
  end

  test "a wrong password and an unknown address look the same, and attempts run out" do
    confirmed_user("ada@example.com")

    assert {:error, :invalid_credentials} =
             Auth.email_sign_in("ada@example.com", "not the password", @network)

    assert {:error, :invalid_credentials} =
             Auth.email_sign_in("nobody@example.com", @password, @network)

    assert {:error, :invalid_credentials} = Auth.email_sign_in(nil, nil, @network)

    for _attempt <- 1..9 do
      Auth.email_sign_in("ada@example.com", "not the password", "198.51.100.1")
    end

    assert {:error, :rate_limited} =
             Auth.email_sign_in("ada@example.com", @password, "198.51.100.2")
  end

  test "a reset link sets a new password once and ends every session" do
    user = confirmed_user("ada@example.com")
    session = Auth.issue_token("session", user.id)

    assert :ok = Auth.request_password_reset("nobody@example.com", @network)
    assert_no_email_sent()
    assert :ok = Auth.request_password_reset("Ada@example.com", @network)
    token = emailed_token("Reset your Phemera password")

    assert {:error, %Ecto.Changeset{}} = Auth.reset_password(token, "short")
    assert {:error, :invalid_link} = Auth.reset_password("unknown", "a brand new password")
    assert {:ok, ^user} = Auth.reset_password(token, "a brand new password")
    assert {:error, :invalid_link} = Auth.reset_password(token, "yet another password")

    refute Auth.session(session)
    assert {:ok, ^user} = Auth.email_sign_in("ada@example.com", "a brand new password", @network)

    assert {:error, :invalid_credentials} =
             Auth.email_sign_in("ada@example.com", @password, @network)
  end

  test "resetting the password of an unconfirmed address confirms it" do
    {:ok, identity} = Auth.email_sign_up(sign_up("ada@example.com"), @network)
    emailed_token("Confirm your email for Phemera")
    Auth.request_password_reset("ada@example.com", @network)

    assert {:ok, %User{}} =
             Auth.reset_password(
               emailed_token("Reset your Phemera password"),
               "a brand new password"
             )

    assert %Identity{confirmed_at: %DateTime{}} = Repo.get!(Identity, identity.id)
  end

  test "reset and confirmation emails to one address are capped" do
    confirmed_user("ada@example.com")
    flush_emails()

    for _request <- 1..5, do: Auth.request_password_reset("ada@example.com", @network)

    assert Repo.aggregate(from(t in Token, where: t.kind == "reset_password"), :count) == 2
  end

  test "a Google account adds a password for its verified address right away" do
    user = google_user("Ada@Example.com")
    session = Auth.issue_token("session", user.id)

    assert {:ok, :updated} = Auth.set_password(user, %{"password" => @password})

    assert %Identity{subject: "ada@example.com", confirmed_at: %DateTime{}} =
             Auth.email_identity(user)

    assert Auth.session(session)
    assert_no_email_sent()
    assert {:ok, ^user} = Auth.email_sign_in("ada@example.com", @password, @network)

    assert {:ok, _} = Auth.unlink_oauth(user, "google")
    assert Auth.email_identity(user)
    assert {:error, :last_sign_in_method} = Auth.remove_password(user)
  end

  test "a GitHub account adds a password for its verified address right away" do
    {:ok, user, :created} =
      Auth.oauth_sign_up("github", %{
        "sub" => 1_024,
        "email" => "Grace@Example.com",
        "email_verified" => true
      })

    assert {:ok, :updated} = Auth.set_password(user, %{"password" => @password})

    assert %Identity{subject: "grace@example.com", confirmed_at: %DateTime{}} =
             Auth.email_identity(user)

    assert_no_email_sent()
  end

  test "any other address has to be confirmed before it can sign in" do
    user = google_user("ada@example.com")

    assert {:ok, :confirmation_sent} =
             Auth.set_password(user, %{"email" => "other@example.com", "password" => @password})

    assert {:error, :unconfirmed} = Auth.email_sign_in("other@example.com", @password, @network)
    assert {:ok, _} = Auth.remove_password(user)
    refute Auth.email_identity(user)
  end

  test "an account can't take an address that already signs in to another one" do
    confirmed_user("ada@example.com")
    user = passkey_user()
    flush_emails()

    assert {:ok, :confirmation_sent} =
             Auth.set_password(user, %{"email" => "ada@example.com", "password" => @password})

    refute Auth.email_identity(user)
    assert_email_sent(subject: "You already have a Phemera account")
  end

  test "changing the password ends the account's sessions" do
    user = confirmed_user("ada@example.com")
    session = Auth.issue_token("session", user.id)

    assert {:error, %Ecto.Changeset{}} = Auth.set_password(user, %{"password" => "short"})
    assert Auth.session(session)
    assert {:ok, :updated} = Auth.set_password(user, %{"password" => "a brand new password"})
    refute Auth.session(session)
    assert {:ok, ^user} = Auth.email_sign_in("ada@example.com", "a brand new password", @network)
  end

  test "step-up accepts only the account's own confirmed password" do
    user = confirmed_user("ada@example.com")
    stranger = passkey_user()

    assert :ok = Auth.verify_password(user, @password)
    assert {:error, :invalid_credentials} = Auth.verify_password(user, "not the password")
    assert {:error, :invalid_credentials} = Auth.verify_password(stranger, @password)

    for _attempt <- 1..9, do: Auth.verify_password(user, "not the password")
    assert {:error, :rate_limited} = Auth.verify_password(user, @password)
  end

  test "unconfirmed sign-ups are deleted after a week" do
    {:ok, stale} = Auth.email_sign_up(sign_up("stale@example.com"), @network)
    {:ok, fresh} = Auth.email_sign_up(sign_up("fresh@example.com"), @network)
    kept = passkey_user()
    Auth.set_password(kept, %{"email" => "kept@example.com", "password" => @password})
    confirmed = confirmed_user("ada@example.com")

    week_ago = DateTime.add(DateTime.utc_now(), -8 * 86_400)

    Repo.update_all(
      from(i in Identity, where: i.subject in ["stale@example.com", "kept@example.com"]),
      set: [inserted_at: week_ago]
    )

    Retention.run()

    refute Repo.get(User, stale.user_id)
    assert Repo.get(User, fresh.user_id)
    assert Repo.get(User, kept.id)
    refute Auth.email_identity(kept)
    assert Auth.email_identity(confirmed)
  end

  test "a throttle bucket fills, then starts over when its window ends" do
    assert :ok = Throttle.hit("bucket", 2, 60)
    assert :ok = Throttle.hit("bucket", 2, 60)
    assert {:error, :rate_limited} = Throttle.hit("bucket", 2, 60)
    assert :ok = Throttle.hit("another", 2, 60)

    Repo.update_all(Throttle, set: [expires_at: DateTime.add(DateTime.utc_now(), -1)])
    assert :ok = Throttle.hit("bucket", 2, 60)
    assert Throttle.prune() == 1
    assert Repo.aggregate(Throttle, :count) == 1
  end

  defp sign_up(email, extra \\ %{}),
    do: Map.merge(%{"email" => email, "password" => @password}, extra)

  defp confirmed_user(email) do
    flush_emails()
    {:ok, identity} = Auth.email_sign_up(sign_up(email), @network)

    {:ok, {user, _identity}} =
      Auth.confirm_email(emailed_token("Confirm your email for Phemera"), %{pending: identity.id})

    user
  end

  defp google_user(email) do
    {:ok, user, :created} =
      Auth.oauth_sign_up("google", %{
        "sub" => Ecto.UUID.generate(),
        "email" => email,
        "email_verified" => true
      })

    user
  end

  defp passkey_user do
    {data, _options} = Auth.signup_options("Grace", :app)
    {:ok, user} = Auth.sign_up(Key.registration(Key.key(), data.challenge), data)
    user
  end

  defp emailed_token(subject) do
    assert_received {:email, %Swoosh.Email{subject: ^subject} = email}
    [_, token] = Regex.run(~r/#([0-9a-f]{64})\s/, email.text_body)
    refute email.html_body =~ @password
    token
  end

  defp flush_emails do
    receive do
      {:email, _email} -> flush_emails()
    after
      0 -> :ok
    end
  end
end
