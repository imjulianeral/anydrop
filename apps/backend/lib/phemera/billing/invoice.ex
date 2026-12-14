defmodule Phemera.Billing.Invoice do
  @moduledoc """
  A Creem transaction that was paid, as the backoffice counts revenue. Creem
  keeps the transaction and its invoice; this holds the amount and when it
  was paid.
  """
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id
  schema "billing_invoices" do
    belongs_to :user, Phemera.Auth.User
    field :creem_transaction_id, :string
    field :amount_paid, :integer
    field :currency, :string
    field :paid_at, :utc_datetime
    timestamps(type: :utc_datetime_usec)
  end

  @type t :: %__MODULE__{}
end
