defmodule Phemera.Repo.Migrations.CreateLinkAudience do
  use Ecto.Migration

  def change do
    create table(:link_audience_daily, primary_key: false) do
      add :device_id, references(:devices, type: :string, on_delete: :delete_all),
        primary_key: true

      add :code, :string, size: 7, primary_key: true
      add :day, :date, primary_key: true
      add :dimension, :string, primary_key: true
      add :value, :string, primary_key: true
      add :kind, :string, null: false
      add :count, :bigint, null: false, default: 0
    end

    create index(:link_audience_daily, [:day])

    create table(:link_visitors, primary_key: false) do
      add :day, :date, primary_key: true
      add :scope, :string, primary_key: true
      add :visitor, :binary, primary_key: true
    end

    create table(:visitor_salts, primary_key: false) do
      add :day, :date, primary_key: true
      add :salt, :binary, null: false
    end
  end
end
