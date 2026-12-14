defmodule Phemera.Repo.Migrations.AddEmailPasswordSignIn do
  use Ecto.Migration

  def change do
    alter table(:user_identities) do
      add :hashed_password, :text
      add :confirmed_at, :utc_datetime_usec
    end

    create table(:auth_throttles, primary_key: false) do
      add :key, :string, primary_key: true
      add :count, :integer, null: false, default: 0
      add :expires_at, :utc_datetime_usec, null: false
    end

    create index(:auth_throttles, [:expires_at])
  end
end
