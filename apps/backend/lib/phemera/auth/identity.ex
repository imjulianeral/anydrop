defmodule Phemera.Auth.Identity do
  @moduledoc """
  A way to sign in that belongs to an account: a Google account
  (`provider: "google"`, subject from Google) or an email address with a
  password (`provider: "email"`, subject is the lowercased address).

  The email changesets and password checks follow `mix phx.gen.auth`, with
  Argon2id as the hashing library.
  """
  use Ecto.Schema
  import Ecto.Changeset

  @min_password_length 12
  @max_password_length 128
  @max_email_length 160

  @primary_key {:id, :binary_id, autogenerate: true}
  schema "user_identities" do
    belongs_to :user, Phemera.Auth.User, type: :binary_id
    field :provider, :string
    field :subject, :string
    field :email, :string
    field :picture, :string
    field :password, :string, virtual: true, redact: true
    field :hashed_password, :string, redact: true
    field :confirmed_at, :utc_datetime_usec
    timestamps(type: :utc_datetime_usec)
  end

  @doc """
  Validates the address of an email sign-in and stores it lowercased, so
  `Person@Example.com` and `person@example.com` are the same account.
  """
  def email_changeset(identity, attrs) do
    identity
    |> cast(attrs, [:email])
    |> update_change(:email, &(&1 |> String.trim() |> String.downcase()))
    |> validate_required([:email], message: "Enter your email address.")
    |> validate_format(:email, ~r/^[^@,;\s]+@[^@,;\s]+$/, message: "Enter a valid email address.")
    |> validate_length(:email,
      max: @max_email_length,
      message: "Use an email address of at most %{count} characters."
    )
    |> put_email_subject()
    |> unique_constraint(:email, name: :user_identities_provider_subject_index)
    |> unique_constraint(:email, name: :user_identities_user_id_provider_index)
  end

  defp put_email_subject(%{valid?: true} = changeset),
    do: change(changeset, provider: "email", subject: get_field(changeset, :email))

  defp put_email_subject(changeset), do: changeset

  @doc """
  Validates and hashes a new password.

  The length is capped because hashing cost grows with the input. Pass
  `hash_password: false` to validate without hashing.
  """
  def password_changeset(identity, attrs, opts \\ []) do
    identity
    |> cast(attrs, [:password])
    |> validate_required([:password], message: "Enter a password.")
    |> validate_length(:password,
      min: @min_password_length,
      message: "Use at least %{count} characters."
    )
    |> validate_length(:password,
      max: @max_password_length,
      message: "Use at most %{count} characters."
    )
    |> maybe_hash_password(opts)
  end

  defp maybe_hash_password(changeset, opts) do
    hash_password? = Keyword.get(opts, :hash_password, true)
    password = get_change(changeset, :password)

    if hash_password? && password && changeset.valid? do
      changeset
      |> put_change(:hashed_password, Argon2.hash_pwd_salt(password))
      |> delete_change(:password)
    else
      changeset
    end
  end

  @doc "Marks the address as confirmed: its owner followed the emailed link."
  def confirm_changeset(identity), do: change(identity, confirmed_at: DateTime.utc_now())

  @doc """
  Verifies the password. Without an identity or a stored hash, a dummy hash
  runs instead, so the answer takes as long either way.
  """
  def valid_password?(%__MODULE__{hashed_password: hashed_password}, password)
      when is_binary(hashed_password) and is_binary(password) and byte_size(password) > 0 do
    Argon2.verify_pass(password, hashed_password)
  end

  def valid_password?(_identity, _password) do
    Argon2.no_user_verify()
    false
  end

  @doc "The first field that failed validation and its message, for the form."
  def first_error(%Ecto.Changeset{errors: errors}) do
    {field, {message, opts}} = List.last(errors)

    {field,
     Enum.reduce(opts, message, fn {key, value}, text ->
       String.replace(text, "%{#{key}}", to_string(value))
     end)}
  end
end
