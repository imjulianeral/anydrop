defmodule Phemera.LinkDesigns.Design do
  @moduledoc false
  use Ecto.Schema

  @primary_key {:id, :binary_id, autogenerate: true}
  @foreign_key_type :binary_id
  schema "link_page_designs" do
    belongs_to :team, Phemera.Teams.Team
    field :title, :string
    field :background, :string
    field :color, :string
    # Keys of the images in the files bucket; the Api worker serves them.
    field :logo_key, :string
    field :background_image_key, :string
    timestamps(type: :utc_datetime_usec)
  end
end
