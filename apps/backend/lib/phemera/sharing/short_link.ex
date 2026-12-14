defmodule Phemera.Sharing.ShortLink do
  @moduledoc false

  use Ecto.Schema
  alias Phemera.Sharing.LinkPassword

  import Ecto.Changeset

  @code ~r/^[A-Z0-9]{7}$/u
  @max_url_length 2048

  @primary_key {:code, :string, autogenerate: false}
  @foreign_key_type :string
  schema "short_links" do
    belongs_to :device, Phemera.Accounts.Device
    belongs_to :transfer, Phemera.Sharing.Transfer
    belongs_to :custom_domain, Phemera.CustomDomains.Domain, type: :binary_id
    has_many :events, Phemera.Sharing.LinkEvent, foreign_key: :code, references: :code
    field :target_url, :string
    field :password, :string, virtual: true
    field :password_verifier, :string
    field :view_count, :integer, default: 0
    field :download_count, :integer, default: 0
    field :expires_in, :integer, virtual: true
    field :max_downloads, :integer
    field :expires_at, :naive_datetime_usec
    field :created_at, :naive_datetime_usec
  end

  @type t :: %__MODULE__{
          code: String.t() | nil,
          device_id: String.t() | nil,
          transfer_id: String.t() | nil,
          custom_domain_id: Ecto.UUID.t() | nil,
          target_url: String.t() | nil,
          password_verifier: String.t() | nil,
          view_count: integer(),
          download_count: integer(),
          max_downloads: integer() | nil,
          expires_at: NaiveDateTime.t() | nil,
          created_at: NaiveDateTime.t() | nil
        }

  @spec changeset(t(), map()) :: Ecto.Changeset.t()
  def changeset(link, attrs) do
    link
    |> cast(attrs, [
      :code,
      :device_id,
      :transfer_id,
      :custom_domain_id,
      :target_url,
      :password,
      :expires_in,
      :max_downloads,
      :expires_at,
      :created_at
    ])
    |> Phemera.Sharing.Expiration.validate()
    |> validate_required([:code, :created_at])
    |> validate_expiry()
    |> validate_format(:code, @code)
    |> validate_length(:target_url, max: @max_url_length)
    |> validate_destination()
    |> put_password()
    |> unique_constraint(:code, name: :short_links_pkey)
    |> foreign_key_constraint(:device_id)
    |> foreign_key_constraint(:transfer_id)
    |> foreign_key_constraint(:custom_domain_id)
    |> check_constraint(:expires_at, name: :short_links_permanent_urls_only)
  end

  defp validate_expiry(changeset) do
    if get_field(changeset, :transfer_id),
      do: validate_required(changeset, :expires_at),
      else: changeset
  end

  defp validate_destination(changeset) do
    target_url = get_field(changeset, :target_url)
    transfer_id = get_field(changeset, :transfer_id)

    cond do
      is_binary(transfer_id) ->
        changeset

      not is_binary(target_url) or target_url == "" ->
        add_error(changeset, :target_url, "can't be blank")

      valid_http_url?(target_url) ->
        changeset

      true ->
        add_error(changeset, :target_url, "must be an http or https URL")
    end
  end

  defp valid_http_url?(target_url) do
    case URI.parse(target_url) do
      %URI{scheme: scheme, host: host}
      when scheme in ["http", "https"] and is_binary(host) and host != "" ->
        true

      _other ->
        false
    end
  end

  defp put_password(changeset) do
    case get_change(changeset, :password) do
      password when password in [nil, ""] ->
        changeset

      password when not is_binary(password) ->
        add_error(changeset, :password, "is invalid")

      password ->
        if LinkPassword.valid?(password) do
          put_change(changeset, :password_verifier, LinkPassword.hash(password))
        else
          add_error(changeset, :password, "must be 12–1024 characters")
        end
    end
  end
end
