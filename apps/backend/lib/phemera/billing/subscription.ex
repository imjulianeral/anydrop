defmodule Phemera.Billing.Subscription do
  @moduledoc false
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id
  schema "billing_subscriptions" do
    belongs_to :user, Phemera.Auth.User
    field :creem_subscription_id, :string
    field :creem_extra_subscription_id, :string
    field :status, :string
    field :plan, :string
    field :interval, :string
    field :extra_domains, :integer, default: 0
    field :current_period_end, :utc_datetime
    field :cancel_at_period_end, :boolean, default: false
    timestamps(type: :utc_datetime_usec)
  end

  @type t :: %__MODULE__{}
end
