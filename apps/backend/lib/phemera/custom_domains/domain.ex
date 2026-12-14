defmodule Phemera.CustomDomains.Domain do
  @moduledoc false
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id
  schema "custom_domains" do
    belongs_to :team, Phemera.Teams.Team
    field :hostname, :string
    field :cloudflare_id, :string
    field :status, :string
    field :ssl_status, :string
    field :verification, :map, default: %{}
    field :primary, :boolean, default: false
    timestamps(type: :utc_datetime_usec)
  end

  @type t :: %__MODULE__{}
end
