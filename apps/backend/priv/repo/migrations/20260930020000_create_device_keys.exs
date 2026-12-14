defmodule Phemera.Repo.Migrations.CreateDeviceKeys do
  use Ecto.Migration

  def change do
    create table(:device_keys, primary_key: false) do
      add :device_id, references(:devices, type: :string, on_delete: :delete_all),
        primary_key: true

      add :private_key, :binary, null: false
      timestamps(type: :utc_datetime_usec, updated_at: false)
    end
  end
end
