defmodule Phemera.Repo.Migrations.CreateCustomDomains do
  use Ecto.Migration

  def change do
    create table(:custom_domains, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :team_id, references(:teams, type: :binary_id, on_delete: :delete_all), null: false
      add :hostname, :string, null: false
      add :cloudflare_id, :string
      add :status, :string, null: false
      add :ssl_status, :string
      add :verification, :map, null: false, default: %{}
      timestamps(type: :utc_datetime_usec)
    end

    create unique_index(:custom_domains, [:team_id])
    create unique_index(:custom_domains, [:hostname])

    alter table(:short_links) do
      add :custom_domain_id,
          references(:custom_domains, type: :binary_id, on_delete: :nilify_all)
    end

    create index(:short_links, [:custom_domain_id])
  end
end
