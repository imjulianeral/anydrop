defmodule Phemera.Audience do
  @moduledoc """
  Who opens short links, as daily counts per link: human and bot opens,
  unique visitors, and opens by country, device class, OS, traffic source,
  campaign and hour of the week.

  Unique visitors are counted Plausible-style: a truncated SHA-256 of a salt,
  the address and the user agent. The salt is random, changes every UTC day
  and is deleted with that day's hashes, so a visitor can't be followed from
  one day to the next or traced back to an address. Only the counts remain.
  """
  import Ecto.Query

  require Logger

  alias Phemera.Audience.Visit
  alias Phemera.Repo
  alias Phemera.Usage

  @retention_days 400
  @breakdowns ~w(country device os source campaign hour)
  @max_values 50

  defmacrop counted(row, dimension, value) do
    quote do
      type(
        coalesce(
          filter(
            sum(unquote(row).count),
            unquote(row).dimension == unquote(dimension) and unquote(row).value == unquote(value)
          ),
          0
        ),
        :integer
      )
    end
  end

  @doc "Counts one view of a link. Never fails the open it describes."
  @spec record(map(), Visit.t() | nil, DateTime.t()) :: :ok
  def record(link, visit, at \\ DateTime.utc_now())

  def record(%{device_id: device_id} = link, %Visit{} = visit, at) when is_binary(device_id) do
    case Usage.link_kind(link) do
      nil -> :ok
      kind -> insert(counts(link, kind, visit, at), device_id, DateTime.to_date(at))
    end
  rescue
    error ->
      Logger.warning("audience tracking failed: #{Exception.message(error)}")
      :ok
  end

  def record(_link, _visit, _at), do: :ok

  defp counts(%{code: code, device_id: device_id}, kind, visit, at) do
    if Visit.bot?(visit) do
      [{code, kind, "opens", "bot"}]
    else
      day = DateTime.to_date(at)
      visitor = visitor_hash(visit, day)

      [
        {code, kind, "opens", "human"},
        {code, kind, "country", Visit.country(visit)},
        {code, kind, "device", Visit.device(visit)},
        {code, kind, "os", Visit.os(visit)},
        {code, kind, "source", Visit.source(visit)},
        {code, kind, "hour", hour_of_week(at)}
      ]
      |> add_if(Visit.campaign(visit), &{code, kind, "campaign", &1})
      |> add_if(first_visit?(day, "link:#{code}", visitor), fn _ ->
        {code, kind, "visitors", "link"}
      end)
      |> add_if(first_visit?(day, "owner:#{kind}:#{device_id}", visitor), fn _ ->
        {"", kind, "visitors", "unique"}
      end)
    end
  end

  defp add_if(rows, value, _build) when value in [nil, false], do: rows
  defp add_if(rows, value, build), do: rows ++ [build.(value)]

  defp insert(counts, device_id, day) do
    rows =
      Enum.map(counts, fn {code, kind, dimension, value} ->
        %{
          device_id: device_id,
          code: code,
          day: day,
          kind: kind,
          dimension: dimension,
          value: value,
          count: 1
        }
      end)

    Repo.insert_all("link_audience_daily", rows,
      on_conflict: [inc: [count: 1]],
      conflict_target: [:device_id, :code, :day, :dimension, :value]
    )

    :ok
  end

  defp hour_of_week(at) do
    weekday = at |> DateTime.to_date() |> Date.day_of_week()
    "#{weekday}-#{at.hour |> Integer.to_string() |> String.pad_leading(2, "0")}"
  end

  defp visitor_hash(visit, day) do
    :sha256
    |> :crypto.hash([salt(day), visit.ip || "", 0, visit.user_agent || ""])
    |> binary_part(0, 16)
  end

  defp first_visit?(day, scope, visitor) do
    {inserted, _rows} =
      Repo.insert_all("link_visitors", [%{day: day, scope: scope, visitor: visitor}],
        on_conflict: :nothing,
        conflict_target: [:day, :scope, :visitor]
      )

    inserted == 1
  end

  defp salt(day) do
    case :persistent_term.get({__MODULE__, :salt}, nil) do
      {^day, salt} ->
        salt

      _stale ->
        Repo.insert_all(
          "visitor_salts",
          [%{day: day, salt: :crypto.strong_rand_bytes(32)}],
          on_conflict: :nothing,
          conflict_target: [:day]
        )

        salt = Repo.one!(from(s in "visitor_salts", where: s.day == ^day, select: s.salt))
        :persistent_term.put({__MODULE__, :salt}, {day, salt})
        salt
    end
  end

  @doc """
  Forgets visitor hashes and salts from finished days, and counts older than
  the retention window.
  """
  @spec prune(pos_integer()) :: :ok
  def prune(days \\ @retention_days) do
    today = Date.utc_today()
    Repo.delete_all(from(row in "link_visitors", where: row.day < ^today))
    Repo.delete_all(from(row in "visitor_salts", where: row.day < ^today))
    cutoff = Date.add(today, -days)
    Repo.delete_all(from(row in "link_audience_daily", where: row.day < ^cutoff))
    :ok
  end

  @doc "Human opens, bot opens and unique visitors per day and kind."
  @spec daily([String.t()], Date.t(), Date.t()) :: [map()]
  def daily([], _from, _to), do: []

  def daily(device_ids, from, to) do
    device_ids
    |> scoped(from, to)
    |> where([row], row.dimension in ["opens", "visitors"])
    |> group_by([row], [row.day, row.kind])
    |> select([row], %{
      day: row.day,
      kind: row.kind,
      opens: counted(row, "opens", "human"),
      bots: counted(row, "opens", "bot"),
      visitors: counted(row, "visitors", "unique")
    })
    |> order_by([row], asc: row.day)
    |> Repo.all()
    |> Enum.map(&Map.update!(&1, :day, fn day -> Date.to_iso8601(day) end))
  end

  @doc """
  Opens by country, device, OS, source, campaign and hour of the week over the
  range, per kind. Each dimension keeps its #{@max_values} biggest values.
  Pass `code:` for a single link.
  """
  @spec breakdown([String.t()], Date.t(), Date.t(), keyword()) :: [map()]
  def breakdown(device_ids, from, to, opts \\ [])
  def breakdown([], _from, _to, _opts), do: []

  def breakdown(device_ids, from, to, opts) do
    device_ids
    |> scoped(from, to)
    |> for_code(opts[:code])
    |> where([row], row.dimension in @breakdowns)
    |> group_by([row], [row.kind, row.dimension, row.value])
    |> select([row], %{
      kind: row.kind,
      dimension: row.dimension,
      value: row.value,
      count: type(sum(row.count), :integer)
    })
    |> Repo.all()
    |> Enum.group_by(&{&1.kind, &1.dimension})
    |> Enum.flat_map(fn {_key, rows} ->
      rows |> Enum.sort_by(& &1.count, :desc) |> Enum.take(@max_values)
    end)
  end

  @doc "Human opens and unique visitors per link over the range."
  @spec links([String.t()], Date.t(), Date.t()) :: %{String.t() => map()}
  def links([], _from, _to), do: %{}

  def links(device_ids, from, to) do
    device_ids
    |> scoped(from, to)
    |> where([row], row.code != "" and row.dimension in ["opens", "visitors"])
    |> group_by([row], [row.code, row.kind])
    |> select([row], %{
      code: row.code,
      kind: row.kind,
      opens: counted(row, "opens", "human"),
      visitors: counted(row, "visitors", "link")
    })
    |> Repo.all()
    |> Map.new(&{&1.code, &1})
  end

  defp for_code(query, nil), do: query
  defp for_code(query, code), do: where(query, [row], row.code == ^code)

  defp scoped(device_ids, from, to) do
    from(row in "link_audience_daily",
      where: row.device_id in ^device_ids and row.day >= ^from and row.day <= ^to
    )
  end
end
