defmodule Phemera.Repo.Migrations.CreateLinkPageDesigns do
  use Ecto.Migration

  def change do
    create table(:link_page_designs, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :team_id, references(:teams, type: :binary_id, on_delete: :delete_all), null: false
      add :title, :string
      add :background, :string, null: false
      add :color, :string, null: false
      # Object keys in the files bucket, under link-designs/.
      add :logo_key, :string
      add :background_image_key, :string
      timestamps(type: :utc_datetime_usec)
    end

    create unique_index(:link_page_designs, [:team_id])
  end
end
