defmodule Phemera.Plans do
  @moduledoc """
  What each plan includes, and which plan applies to a person or device.

  A team member works under the team owner's plan, and the whole team shares
  its storage. Everyone else works under their own plan; anonymous devices
  get the free plan. Storage counts every file that is still live, including
  uploads in progress, and frees itself as transfers expire.

  `enterprise` is set by operators for custom contracts
  (`Phemera.Release.set_plan/2`); the others come from Creem through
  `Phemera.Billing`.
  """
  import Ecto.Query

  alias Phemera.Accounts.Device
  alias Phemera.Auth.User
  alias Phemera.Repo
  alias Phemera.Sharing.Transfer
  alias Phemera.Teams
  alias Phemera.Teams.Member
  alias Phemera.Teams.Team

  @gb 1_000_000_000
  @day 86_400
  @week 7 * @day

  @plans %{
    "free" => %{
      storage_bytes: nil,
      max_file_bytes: 2 * @gb,
      max_expiry_seconds: @day,
      seats: 1,
      custom_domains: 0,
      extra_domains: false,
      teams: false
    },
    "pro" => %{
      storage_bytes: 100 * @gb,
      max_file_bytes: 10 * @gb,
      max_expiry_seconds: @week,
      seats: 1,
      custom_domains: 0,
      extra_domains: false,
      teams: false
    },
    "team" => %{
      storage_bytes: 1_000 * @gb,
      max_file_bytes: 100 * @gb,
      max_expiry_seconds: @week,
      seats: 10,
      custom_domains: 1,
      extra_domains: false,
      teams: true
    },
    "multi_team" => %{
      storage_bytes: 2_500 * @gb,
      max_file_bytes: 500 * @gb,
      max_expiry_seconds: @week,
      seats: 25,
      custom_domains: 10,
      extra_domains: true,
      teams: true
    },
    "enterprise" => %{
      storage_bytes: nil,
      max_file_bytes: nil,
      max_expiry_seconds: @week,
      seats: 200,
      custom_domains: 50,
      extra_domains: false,
      teams: true
    }
  }

  @prices %{
    "pro" => %{month: 400, year: 4_000},
    "team" => %{month: 2_500, year: 25_000},
    "multi_team" => %{month: 5_000, year: 50_000},
    "extra_domain" => %{month: 100, year: 1_000}
  }

  @features %{
    devices: "pro",
    link: "pro",
    customization: "team",
    groups: "team",
    dashboard: "team",
    mcp: "team"
  }
  @ranks %{"free" => 0, "pro" => 1, "team" => 2, "multi_team" => 3, "enterprise" => 4}

  @free_daily_bytes 10 * @gb
  @live_statuses ~w(pending uploaded delivered)

  @type name :: String.t()
  @type limits :: %{
          storage_bytes: pos_integer() | nil,
          max_file_bytes: pos_integer() | nil,
          max_expiry_seconds: pos_integer(),
          seats: pos_integer(),
          custom_domains: non_neg_integer(),
          extra_domains: boolean(),
          teams: boolean()
        }

  @doc "Plans people can buy, cheapest first."
  @spec paid() :: [name()]
  def paid, do: ~w(pro team multi_team)

  @doc "The paid plans with their prices and limits, for the plan picker."
  @spec catalog() :: map()
  def catalog do
    %{
      plans:
        Enum.map(paid(), fn plan ->
          %{id: plan, prices: @prices[plan], limits: public_limits(plan)}
        end),
      extra_domain: @prices["extra_domain"],
      free: public_limits("free") |> Map.put(:daily_bytes, @free_daily_bytes),
      features: @features
    }
  end

  @type feature :: :devices | :link | :customization | :groups | :dashboard | :mcp

  @doc """
  Whether a plan includes a feature. Tests run with the rules open unless
  they ask for them (`config :phemera, :plan_features`), so most of them can
  use a bare device.
  """
  @spec includes?(name(), feature()) :: boolean()
  def includes?(plan, feature) do
    not enforced?() or
      Map.get(@ranks, plan, 0) >= Map.fetch!(@ranks, Map.fetch!(@features, feature))
  end

  @doc "`:ok`, or the plan the scope would need for the feature."
  @spec check_feature(%{plan: name()}, feature()) ::
          :ok | {:error, {:feature, feature(), name()}}
  def check_feature(%{plan: plan}, feature) do
    if includes?(plan, feature),
      do: :ok,
      else: {:error, {:feature, feature, Map.fetch!(@features, feature)}}
  end

  defp enforced? do
    mode =
      Process.get(:phemera_plan_features) ||
        Application.get_env(:phemera, :plan_features, :enforce)

    mode == :enforce
  end

  @spec names() :: [name()]
  def names, do: Map.keys(@plans)

  @spec limits(name()) :: limits()
  def limits(plan), do: Map.get(@plans, plan, @plans["free"])

  @spec free_daily_bytes() :: pos_integer()
  def free_daily_bytes, do: @free_daily_bytes

  @spec teams?(name()) :: boolean()
  def teams?(plan), do: limits(plan).teams

  @doc """
  The plan someone works under and whose storage they draw from: the team's
  when they're on one, their own otherwise.
  """
  @spec scope(User.t() | Ecto.UUID.t() | nil) ::
          %{plan: name(), team: Team.t() | nil, user_id: Ecto.UUID.t() | nil}
  def scope(nil), do: %{plan: "free", team: nil, user_id: nil}
  def scope(%User{id: id}), do: scope(id)

  def scope(user_id) when is_binary(user_id) do
    case Teams.membership(user_id) do
      {team, _role} ->
        %{plan: plan_of(team.owner_id), team: team, user_id: user_id}

      nil ->
        %{plan: plan_of(user_id), team: nil, user_id: user_id}
    end
  end

  @spec for_device(Device.t()) :: %{
          plan: name(),
          team: Team.t() | nil,
          user_id: Ecto.UUID.t() | nil
        }
  def for_device(%Device{user_id: user_id}), do: scope(user_id)

  @doc "The team's plan: its owner's."
  @spec for_team(Team.t()) :: name()
  def for_team(%Team{owner_id: owner_id}), do: plan_of(owner_id)

  @doc "Bytes held by live files in the scope's storage."
  @spec storage_used(map()) :: non_neg_integer()
  def storage_used(%{user_id: nil}), do: 0

  def storage_used(%{team: %Team{id: team_id}}) do
    live_bytes(
      from device in Device,
        join: member in Member,
        on: member.user_id == device.user_id,
        where: member.team_id == ^team_id,
        select: device.id
    )
  end

  def storage_used(%{user_id: user_id}),
    do: live_bytes(from(device in Device, where: device.user_id == ^user_id, select: device.id))

  @doc """
  Whether a new file of `bytes` fits the scope's plan. Returns the reason
  when it doesn't, with the limit that applies.
  """
  @spec check_file(map(), integer()) ::
          :ok
          | {:error, {:file_too_large, pos_integer(), name()}}
          | {:error, {:storage_full, pos_integer(), name()}}
  def check_file(%{plan: plan} = scope, bytes) when is_integer(bytes) do
    limits = limits(plan)

    cond do
      is_integer(limits.max_file_bytes) and bytes > limits.max_file_bytes ->
        {:error, {:file_too_large, limits.max_file_bytes, plan}}

      is_integer(limits.storage_bytes) and storage_used(scope) + bytes > limits.storage_bytes ->
        {:error, {:storage_full, limits.storage_bytes, plan}}

      true ->
        :ok
    end
  end

  def check_file(_scope, _bytes), do: :ok

  @spec check_expiry(map(), term()) :: :ok | {:error, {:expiry_too_long, pos_integer(), name()}}
  def check_expiry(%{plan: plan}, seconds) when is_integer(seconds) do
    max = limits(plan).max_expiry_seconds
    if seconds > max, do: {:error, {:expiry_too_long, max, plan}}, else: :ok
  end

  def check_expiry(_scope, _seconds), do: :ok

  @doc """
  Counts a free upload against its network's daily allowance, or refuses it
  when the day's total would pass #{div(@free_daily_bytes, @gb)} GB. Only a
  hash of the address is stored.
  """
  @spec reserve_free_bytes(String.t(), non_neg_integer()) ::
          :ok | {:error, {:daily_limit, pos_integer(), name()}}
  def reserve_free_bytes(ip, bytes) when is_binary(ip) and is_integer(bytes) do
    over = {:error, {:daily_limit, @free_daily_bytes, "free"}}
    limit = @free_daily_bytes - bytes

    on_conflict =
      from day in "free_upload_days",
        where: day.bytes <= ^limit,
        update: [inc: [bytes: ^bytes]]

    if bytes > @free_daily_bytes do
      over
    else
      {count, _rows} =
        Repo.insert_all(
          "free_upload_days",
          [%{ip_hash: Phemera.Rooms.ip_hash(ip), day: Date.utc_today(), bytes: bytes}],
          on_conflict: on_conflict,
          conflict_target: [:ip_hash, :day]
        )

      if count == 1, do: :ok, else: over
    end
  end

  def reserve_free_bytes(_ip, _bytes), do: :ok

  @doc "Drops daily free-upload counters from before yesterday."
  @spec prune_free_days() :: :ok
  def prune_free_days do
    cutoff = Date.add(Date.utc_today(), -1)
    Repo.delete_all(from(day in "free_upload_days", where: day.day < ^cutoff))
    :ok
  end

  @doc "What the plan panel shows: the plan, its limits and what's used."
  @spec summary(User.t()) :: map()
  def summary(%User{} = user) do
    scope = scope(user)

    %{
      plan: scope.plan,
      own_plan: user.plan,
      inherited: not is_nil(scope.team) and scope.team.owner_id != user.id,
      limits: public_limits(scope.plan),
      usage: %{storage_bytes: storage_used(scope)}
    }
  end

  @doc "Why an upload doesn't fit, in words, with the plan that would fit it."
  @spec limit_message(term()) :: String.t()
  def limit_message({:file_too_large, max, plan}),
    do:
      "#{label(plan)} sends files up to #{format_bytes(max)}.#{upgrade_hint(plan, :max_file_bytes)}"

  def limit_message({:storage_full, quota, plan}),
    do:
      "Your #{format_bytes(quota)} of #{label(plan)} storage is full. It frees up as transfers expire.#{upgrade_hint(plan, :storage_bytes)}"

  def limit_message({:daily_limit, cap, _plan}),
    do:
      "Free uploads are limited to #{format_bytes(cap)} a day per network. Sign in and choose a plan to send more."

  def limit_message({:feature, feature, plan}),
    do:
      "#{feature_name(feature)} come with #{label(plan)} and larger plans. Choose one under Plan & billing in your account."

  def limit_message({:expiry_too_long, max, plan}),
    do:
      "#{label(plan)} keeps transfers up to #{format_seconds(max)}.#{upgrade_hint(plan, :max_expiry_seconds)}"

  defp feature_name(:devices), do: "Saved devices"
  defp feature_name(:link), do: "Links"
  defp feature_name(:customization), do: "Custom link pages"
  defp feature_name(:groups), do: "Groups"
  defp feature_name(:dashboard), do: "The dashboard and its figures"
  defp feature_name(:mcp), do: "The MCP server and its tools"

  @spec label(name()) :: String.t()
  def label("free"), do: "The free plan"
  def label("pro"), do: "Pro"
  def label("team"), do: "Team"
  def label("multi_team"), do: "Multi Team"
  def label("enterprise"), do: "Enterprise"
  def label(_plan), do: "Your plan"

  @spec format_bytes(non_neg_integer()) :: String.t()
  def format_bytes(bytes) when bytes >= 1_000 * @gb, do: "#{trim(bytes / (1_000 * @gb))} TB"
  def format_bytes(bytes), do: "#{trim(bytes / @gb)} GB"

  defp trim(number) do
    rounded = Float.round(number * 1.0, 1)

    if rounded == trunc(rounded),
      do: Integer.to_string(trunc(rounded)),
      else: Float.to_string(rounded)
  end

  defp format_seconds(seconds) when seconds >= @week, do: "#{div(seconds, @day)} days"
  defp format_seconds(seconds) when seconds >= @day, do: "#{div(seconds, 3600)} hours"
  defp format_seconds(seconds), do: "#{div(seconds, 3600)} hours"

  defp upgrade_hint(plan, key) do
    current = limits(plan)[key] || 0

    paid()
    |> Enum.find(fn candidate ->
      value = limits(candidate)[key]
      is_integer(value) and value > current
    end)
    |> case do
      nil -> ""
      next -> " #{label(next)} allows #{describe(key, limits(next)[key])}."
    end
  end

  defp describe(:max_expiry_seconds, value), do: format_seconds(value)
  defp describe(:storage_bytes, value), do: format_bytes(value) <> " of storage"
  defp describe(_key, value), do: format_bytes(value)

  defp public_limits(plan),
    do:
      Map.take(limits(plan), [
        :storage_bytes,
        :max_file_bytes,
        :max_expiry_seconds,
        :seats,
        :custom_domains
      ])

  defp plan_of(user_id) do
    Repo.one(from user in User, where: user.id == ^user_id, select: user.plan) || "free"
  end

  defp live_bytes(device_ids) do
    now = Phemera.Time.now()

    Repo.one(
      from transfer in Transfer,
        where: transfer.sender_id in subquery(device_ids),
        where: transfer.kind == "file" and transfer.status in @live_statuses,
        where: transfer.expires_at > ^now,
        select: type(coalesce(sum(transfer.byte_size), 0), :integer)
    ) || 0
  end
end
