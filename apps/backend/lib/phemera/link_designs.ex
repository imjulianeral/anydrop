defmodule Phemera.LinkDesigns do
  @moduledoc """
  How a team's short link pages look: a logo, a title and a background. Each
  team has at most one design, and only its owner changes it. A link shows the
  design of the team whose member owns the device it was created on; every
  other link keeps the default look.
  """
  import Ecto.Query

  alias Phemera.Accounts.Device
  alias Phemera.Auth.User
  alias Phemera.LinkDesigns.Design
  alias Phemera.ObjectStore
  alias Phemera.Plans
  alias Phemera.Repo
  alias Phemera.Teams
  alias Phemera.Teams.Member
  alias Phemera.Teams.Team

  @shaders ~w(neuro-noise mesh-gradient grain-gradient warp waves dot-orbit)
  @default_background "neuro-noise"
  @default_color "#47a6ff"
  @max_title_length 60
  @max_bytes %{logo: 512 * 1024, background_image: 2 * 1024 * 1024}
  @color ~r/^#[0-9a-f]{6}$/u
  @uuid "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
  @key Regex.compile!("^link-designs/#{@uuid}/(logo|background_image)/#{@uuid}$", "u")

  @type slot :: :logo | :background_image
  @type access :: :owner | :member | :none

  @spec max_bytes(slot()) :: pos_integer()
  def max_bytes(slot), do: Map.fetch!(@max_bytes, slot)

  @doc "The person's team design, and whether they own it, only see it, or have no team."
  @spec for_user(User.t()) :: {access(), Design.t() | nil}
  def for_user(user) do
    case Teams.membership(user) do
      nil -> {:none, nil}
      {team, role} -> {access(role), design(team)}
    end
  end

  @doc """
  The design for links created on this device: its owner's team's, while the
  team's plan includes link pages.
  """
  @spec for_device_id(String.t() | nil) :: Design.t() | nil
  def for_device_id(device_id) when is_binary(device_id) do
    Repo.one(
      from design in Design,
        join: member in Member,
        on: member.team_id == design.team_id,
        join: device in Device,
        on: device.user_id == member.user_id,
        join: team in Team,
        on: team.id == design.team_id,
        join: owner in User,
        on: owner.id == team.owner_id,
        where: device.id == ^device_id,
        where: owner.plan in ^Enum.filter(Plans.names(), &Plans.teams?/1)
    )
  end

  def for_device_id(_device_id), do: nil

  @doc "Sets the title, background and accent color together."
  @spec update(User.t(), map()) :: {:ok, Design.t()} | {:error, atom()}
  def update(user, params) do
    with {:ok, team} <- owned_team(user) do
      design = design(team) || new(team)

      with {:ok, title} <- normalize_title(params["title"]),
           {:ok, background} <- normalize_background(params["background"], design),
           {:ok, color} <- normalize_color(params["color"]) do
        design
        |> Ecto.Changeset.change(title: title, background: background, color: color)
        |> Repo.insert_or_update()
      end
    end
  end

  @doc """
  Stores an uploaded image in the files bucket, then points the design at it.
  Choosing a background image also shows it. The replaced image is deleted.
  """
  @spec put_image(User.t(), slot(), binary()) :: {:ok, Design.t()} | {:error, atom()}
  def put_image(user, slot, data) when is_binary(data) do
    with {:ok, team} <- owned_team(user),
         :ok <- check_size(slot, data),
         {:ok, type} <- sniff_type(data),
         key = "link-designs/#{team.id}/#{slot}/#{Ecto.UUID.generate()}",
         :ok <- store(key, data, type) do
      design = design(team) || new(team)
      previous = Map.fetch!(design, key_field(slot))
      shown = if slot == :background_image, do: [background: "image"], else: []

      case design
           |> Ecto.Changeset.change([{key_field(slot), key} | shown])
           |> Repo.insert_or_update() do
        {:ok, design} ->
          delete_objects([previous])
          {:ok, design}

        {:error, _changeset} ->
          delete_objects([key])
          {:error, :storage_unavailable}
      end
    end
  end

  @spec remove_image(User.t(), slot()) :: {:ok, Design.t() | nil} | {:error, atom()}
  def remove_image(user, slot) do
    with {:ok, team} <- owned_team(user) do
      case design(team) do
        nil -> {:ok, nil}
        design -> clear_image(design, slot)
      end
    end
  end

  @doc "Back to the default look."
  @spec reset(User.t()) :: {:ok, nil} | {:error, atom()}
  def reset(user) do
    with {:ok, team} <- owned_team(user) do
      keys = object_keys(team_id: team.id)
      Repo.delete_all(from design in Design, where: design.team_id == ^team.id)
      delete_objects(keys)
      {:ok, nil}
    end
  end

  @doc """
  Image keys of the team with `team_id:`, or of the team `owner_id:` owns.
  Collect them before deleting a team or its owner, whose rows cascade to the
  design, then pass them to `delete_objects/1`.
  """
  @spec object_keys(team_id: Ecto.UUID.t()) :: [String.t()]
  @spec object_keys(owner_id: Ecto.UUID.t()) :: [String.t()]
  def object_keys(team_id: team_id),
    do: keys_query() |> where([design], design.team_id == ^team_id) |> Repo.all() |> flatten()

  def object_keys(owner_id: owner_id) do
    keys_query()
    |> join(:inner, [design], team in Team, on: team.id == design.team_id)
    |> where([_design, team], team.owner_id == ^owner_id)
    |> Repo.all()
    |> flatten()
  end

  @doc "Deletes stored images. Best effort: storage failures are ignored."
  @spec delete_objects([String.t() | nil]) :: :ok
  def delete_objects(keys) do
    for key <- keys, is_binary(key), do: ObjectStore.delete(key)
    :ok
  end

  @doc "Whether `key` names a link page image, the only objects the media route serves."
  @spec media_key?(String.t()) :: boolean()
  def media_key?(key) when is_binary(key), do: Regex.match?(@key, key)
  def media_key?(_key), do: false

  @doc "The image type the bytes start with, whatever the upload claimed."
  @spec sniff_type(binary()) :: {:ok, String.t()} | {:error, :unsupported_image}
  def sniff_type(<<0x89, "PNG", 0x0D, 0x0A, 0x1A, 0x0A, _rest::binary>>), do: {:ok, "image/png"}
  def sniff_type(<<0xFF, 0xD8, 0xFF, _rest::binary>>), do: {:ok, "image/jpeg"}
  def sniff_type(<<"GIF8", v, "a", _rest::binary>>) when v in [?7, ?9], do: {:ok, "image/gif"}

  def sniff_type(<<"RIFF", _size::binary-size(4), "WEBP", _rest::binary>>),
    do: {:ok, "image/webp"}

  def sniff_type(_data), do: {:error, :unsupported_image}

  @doc "The design as the editor and link pages see it; defaults when there is none."
  @spec json(Design.t() | nil) :: map()
  def json(nil) do
    %{
      title: nil,
      background: @default_background,
      color: @default_color,
      logo_url: nil,
      background_image_url: nil
    }
  end

  def json(%Design{} = design) do
    %{
      title: design.title,
      background: design.background,
      color: design.color,
      logo_url: image_url(design, :logo),
      background_image_url: image_url(design, :background_image)
    }
  end

  @spec limits() :: map()
  def limits do
    %{
      max_title_length: @max_title_length,
      max_logo_bytes: max_bytes(:logo),
      max_background_image_bytes: max_bytes(:background_image),
      backgrounds: @shaders ++ ["image"]
    }
  end

  defp new(%Team{id: team_id}),
    do: %Design{team_id: team_id, background: @default_background, color: @default_color}

  defp design(%Team{id: team_id}), do: Repo.get_by(Design, team_id: team_id)

  defp owned_team(user) do
    case Teams.membership(user) do
      {team, "owner"} -> if Teams.active?(team), do: {:ok, team}, else: {:error, :plan_required}
      {_team, _role} -> {:error, :not_owner}
      nil -> {:error, :no_team}
    end
  end

  defp access("owner"), do: :owner
  defp access(_role), do: :member

  defp clear_image(design, slot) do
    previous = Map.fetch!(design, key_field(slot))

    background =
      if slot == :background_image and design.background == "image",
        do: [background: @default_background],
        else: []

    {:ok, design} =
      design
      |> Ecto.Changeset.change([{key_field(slot), nil} | background])
      |> Repo.update()

    delete_objects([previous])
    {:ok, design}
  end

  defp store(key, data, type) do
    case ObjectStore.put(key, data, type) do
      :ok -> :ok
      {:error, _reason} -> {:error, :storage_unavailable}
    end
  end

  defp keys_query,
    do: from(design in Design, select: [design.logo_key, design.background_image_key])

  defp flatten(rows), do: rows |> List.flatten() |> Enum.reject(&is_nil/1)

  defp image_url(design, slot) do
    case Map.fetch!(design, key_field(slot)) do
      nil -> nil
      key -> "/media/" <> key
    end
  end

  defp normalize_title(title) when title in [nil, ""], do: {:ok, nil}

  defp normalize_title(title) when is_binary(title) do
    title = String.trim(title)

    cond do
      title == "" -> {:ok, nil}
      String.length(title) > @max_title_length -> {:error, :invalid_title}
      not String.printable?(title) -> {:error, :invalid_title}
      true -> {:ok, title}
    end
  end

  defp normalize_title(_title), do: {:error, :invalid_title}

  defp normalize_background("image", %Design{background_image_key: nil}),
    do: {:error, :missing_background_image}

  defp normalize_background(background, _design) when background in ["image" | @shaders],
    do: {:ok, background}

  defp normalize_background(_background, _design), do: {:error, :invalid_background}

  defp normalize_color(color) when is_binary(color) do
    color = String.downcase(color)
    if Regex.match?(@color, color), do: {:ok, color}, else: {:error, :invalid_color}
  end

  defp normalize_color(_color), do: {:error, :invalid_color}

  defp check_size(slot, data) do
    cond do
      byte_size(data) == 0 -> {:error, :empty_image}
      byte_size(data) > max_bytes(slot) -> {:error, :image_too_large}
      true -> :ok
    end
  end

  defp key_field(:logo), do: :logo_key
  defp key_field(:background_image), do: :background_image_key
end
