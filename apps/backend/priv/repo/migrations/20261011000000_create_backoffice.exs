defmodule Phemera.Repo.Migrations.CreateBackoffice do
  use Ecto.Migration

  def change do
    alter table(:users) do
      add :operator, :boolean, null: false, default: false
    end

    create table(:billing_invoices, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :nilify_all)
      add :stripe_invoice_id, :string, null: false
      add :amount_paid, :bigint, null: false
      add :currency, :string, null: false
      add :paid_at, :utc_datetime, null: false
      timestamps(type: :utc_datetime_usec)
    end

    create unique_index(:billing_invoices, [:stripe_invoice_id])
    create index(:billing_invoices, [:paid_at])
    create index(:billing_invoices, [:user_id])
    create index(:users, [:inserted_at])
  end
end
