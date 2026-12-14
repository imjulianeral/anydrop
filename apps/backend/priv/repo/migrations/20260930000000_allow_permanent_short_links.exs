defmodule Phemera.Repo.Migrations.AllowPermanentShortLinks do
  use Ecto.Migration

  def change do
    alter table(:short_links) do
      modify :expires_at, :naive_datetime_usec,
        null: true,
        from: {:naive_datetime_usec, null: false}
    end

    create constraint(:short_links, :short_links_permanent_urls_only,
             check: "expires_at IS NOT NULL OR transfer_id IS NULL"
           )
  end
end
