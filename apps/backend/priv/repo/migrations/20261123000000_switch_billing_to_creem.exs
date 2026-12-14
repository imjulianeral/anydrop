defmodule Phemera.Repo.Migrations.SwitchBillingToCreem do
  use Ecto.Migration

  def change do
    rename table(:users), :stripe_customer_id, to: :creem_customer_id
    rename_index("users_stripe_customer_id_index", "users_creem_customer_id_index")

    rename table(:billing_subscriptions), :stripe_subscription_id, to: :creem_subscription_id

    rename_index(
      "billing_subscriptions_stripe_subscription_id_index",
      "billing_subscriptions_creem_subscription_id_index"
    )

    alter table(:billing_subscriptions) do
      add :creem_extra_subscription_id, :string
    end

    create unique_index(:billing_subscriptions, [:creem_extra_subscription_id])

    rename table(:billing_invoices), :stripe_invoice_id, to: :creem_transaction_id

    rename_index(
      "billing_invoices_stripe_invoice_id_index",
      "billing_invoices_creem_transaction_id_index"
    )
  end

  defp rename_index(from, to) do
    execute "ALTER INDEX #{from} RENAME TO #{to}", "ALTER INDEX #{to} RENAME TO #{from}"
  end
end
