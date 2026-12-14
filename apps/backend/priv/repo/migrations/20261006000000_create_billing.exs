defmodule Phemera.Repo.Migrations.CreateBilling do
  use Ecto.Migration

  def change do
    alter table(:users) do
      add :stripe_customer_id, :string
    end

    create unique_index(:users, [:stripe_customer_id])

    create table(:billing_subscriptions, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :stripe_subscription_id, :string
      add :status, :string, null: false
      add :plan, :string, null: false
      add :interval, :string, null: false
      add :extra_domains, :integer, null: false, default: 0
      add :current_period_end, :utc_datetime
      add :cancel_at_period_end, :boolean, null: false, default: false
      timestamps(type: :utc_datetime_usec)
    end

    create unique_index(:billing_subscriptions, [:user_id])
    create unique_index(:billing_subscriptions, [:stripe_subscription_id])

    create table(:free_upload_days, primary_key: false) do
      add :ip_hash, :string, primary_key: true
      add :day, :date, primary_key: true
      add :bytes, :bigint, null: false, default: 0
    end

    drop unique_index(:custom_domains, [:team_id])
    create index(:custom_domains, [:team_id])

    alter table(:custom_domains) do
      add :primary, :boolean, null: false, default: false
    end

    execute "UPDATE custom_domains SET \"primary\" = true", ""

    create unique_index(:custom_domains, [:team_id],
             where: "\"primary\"",
             name: :custom_domains_team_primary_index
           )
  end
end
