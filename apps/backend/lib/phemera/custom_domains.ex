defmodule Phemera.CustomDomains do
  @moduledoc """
  A team's own hostnames for its short links, such as `links.acme.com`. The
  plan sets how many a team may connect (`Phemera.Plans`, plus any extra
  domains bought on Multi Team), and only the owner connects or removes
  them. New links use the team's primary domain. Links keep their domain for
  life; a link opens only on its own domain, and a domain only opens its own
  team's links.

  Hostnames are Cloudflare for SaaS custom hostnames on the website's zone
  (`Phemera.Cloudflare.CustomHostnames`).
  """
  import Ecto.Query

  require Logger

  alias Phemera.Accounts.Device
  alias Phemera.Auth.User
  alias Phemera.Cloudflare.CustomHostnames
  alias Phemera.CustomDomains.Domain
  alias Phemera.Plans
  alias Phemera.Repo
  alias Phemera.Sharing.ShortLink
  alias Phemera.Teams
  alias Phemera.Teams.Member
  alias Phemera.Teams.Team

  @label ~r/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u
  @max_length 253
  @reserved ~w(localhost workers.dev pages.dev cloudflare.com)
  @two_label_suffixes ~w(
    co.uk org.uk ac.uk gov.uk me.uk com.au net.au org.au co.nz co.jp co.kr
    com.br com.mx org.mx gob.mx com.ar com.co com.pe co.in com.cn com.tr
    co.za com.sg com.hk
  )
  @refresh_interval_seconds 10
  @pending_days 7

  @type access :: :owner | :member | :none

  @doc """
  The person's team domains, primary first, with whether they own them, only
  see them, or have no team, and how many the plan allows.
  """
  @spec for_user(User.t()) :: {access(), [Domain.t()], non_neg_integer()}
  def for_user(user) do
    case Teams.membership(user) do
      nil ->
        {:none, [], 0}

      {team, role} ->
        {access(role), team |> domains() |> Enum.map(&maybe_refresh/1), allowance(team)}
    end
  end

  @doc "How many domains the team may connect: its plan's, plus any bought on top."
  @spec allowance(Team.t()) :: non_neg_integer()
  def allowance(%Team{} = team) do
    plan = Plans.for_team(team)

    extra =
      if Plans.limits(plan).extra_domains,
        do: Phemera.Billing.extra_domains(team.owner_id),
        else: 0

    Plans.limits(plan).custom_domains + extra
  end

  @spec count(Team.t()) :: non_neg_integer()
  def count(%Team{id: team_id}),
    do: Repo.aggregate(from(domain in Domain, where: domain.team_id == ^team_id), :count)

  @spec connect(User.t(), term()) :: {:ok, Domain.t()} | {:error, term()}
  def connect(user, hostname) do
    with {:ok, team} <- owned_team(user),
         {:ok, hostname} <- normalize(hostname),
         :ok <- check_available(team, hostname) do
      case Repo.get_by(Domain, team_id: team.id, hostname: hostname) do
        %Domain{} = existing -> {:ok, refresh(existing)}
        nil -> with :ok <- check_allowance(team), do: create(team, hostname)
      end
    end
  end

  @doc "Makes the domain the one new links use."
  @spec make_primary(User.t(), term()) :: {:ok, Domain.t()} | {:error, atom()}
  def make_primary(user, hostname) do
    with {:ok, team} <- owned_team(user),
         %Domain{} = domain <- team_domain(team, hostname) do
      Repo.transaction(fn ->
        from(d in Domain, where: d.team_id == ^team.id and d.primary)
        |> Repo.update_all(set: [primary: false])

        domain |> Ecto.Changeset.change(primary: true) |> Repo.update!()
      end)
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  @doc "Asks Cloudflare for the domain's status and stores it."
  @spec refresh(Domain.t()) :: Domain.t()
  def refresh(%Domain{} = domain) do
    case CustomHostnames.fetch(domain.cloudflare_id) do
      {:ok, hostname} ->
        domain
        |> Ecto.Changeset.change(
          status: hostname.status,
          ssl_status: hostname.ssl_status,
          verification: hostname.verification
        )
        |> Ecto.Changeset.force_change(:updated_at, DateTime.utc_now())
        |> Repo.update!()

      {:error, :not_found} ->
        domain |> Ecto.Changeset.change(status: "deleted") |> Repo.update!()

      {:error, reason} ->
        Logger.warning("Custom hostname refresh failed: #{inspect(reason)}")
        domain
    end
  end

  @doc """
  Disconnects a domain. Its links move back to the main domain, and the
  oldest remaining domain becomes primary if this one was.
  """
  @spec remove(User.t(), term()) :: {:ok, nil} | {:error, atom()}
  def remove(user, hostname) do
    with {:ok, team} <- owned_team(user) do
      case team_domain(team, hostname) do
        nil -> {:ok, nil}
        domain -> delete_domain(domain)
      end
    end
  end

  @doc """
  Removes the newest domains past what the team's plan now allows, after a
  subscription ends or shrinks, so nobody pays Cloudflare for hostnames the
  plan no longer covers. Only the owner's team is affected.
  """
  @spec trim_to_plan(User.t()) :: :ok
  def trim_to_plan(%User{} = user) do
    case Teams.membership(user) do
      {team, "owner"} ->
        team
        |> domains()
        |> Enum.sort_by(&{not &1.primary, DateTime.to_unix(&1.inserted_at, :microsecond)})
        |> Enum.drop(allowance(team))
        |> Enum.each(&delete_domain/1)

      _other ->
        :ok
    end

    :ok
  end

  @doc """
  The domain for links created on this device: its owner's team's primary
  domain, or the oldest active one while the primary is still verifying.
  Teams whose plan no longer includes domains get none.
  """
  @spec active_for_device_id(String.t() | nil) :: Domain.t() | nil
  def active_for_device_id(device_id) when is_binary(device_id) do
    Repo.one(
      from domain in Domain,
        join: member in Member,
        on: member.team_id == domain.team_id,
        join: device in Device,
        on: device.user_id == member.user_id,
        join: team in Team,
        on: team.id == domain.team_id,
        join: owner in User,
        on: owner.id == team.owner_id,
        where: device.id == ^device_id,
        where: domain.status == "active" and domain.ssl_status == "active",
        where: owner.plan in ^domain_plans(),
        order_by: [desc: domain.primary, asc: domain.inserted_at],
        limit: 1
    )
  end

  def active_for_device_id(_device_id), do: nil

  @spec by_hostname(String.t() | nil) :: Domain.t() | nil
  def by_hostname(hostname) when is_binary(hostname),
    do: Repo.get_by(Domain, hostname: String.downcase(hostname))

  def by_hostname(_hostname), do: nil

  @doc """
  Whether a page served from `origin` may show `link`. A link with a domain
  opens only there; a custom domain opens only its own team's links. Without
  an origin (a download opened by navigation, a non-browser client) any link
  opens, as before.
  """
  @spec allowed?(ShortLink.t(), String.t() | nil) ::
          :ok | {:error, :not_found} | {:error, {:moved, String.t()}}
  def allowed?(_link, origin) when origin in [nil, ""], do: :ok

  def allowed?(%ShortLink{} = link, origin) do
    origin_domain = origin |> origin_host() |> by_hostname()
    link_domain_id = link.custom_domain_id

    cond do
      origin_domain && origin_domain.id == link_domain_id -> :ok
      origin_domain -> {:error, :not_found}
      is_nil(link_domain_id) -> :ok
      true -> moved(link)
    end
  end

  @doc "Where a link opens: its domain's page URL, or nil for the main domain."
  @spec host(ShortLink.t()) :: String.t() | nil
  def host(%ShortLink{custom_domain_id: nil}), do: nil

  def host(%ShortLink{custom_domain: %Domain{hostname: hostname}}), do: hostname

  def host(%ShortLink{} = link),
    do:
      link
      |> Repo.preload(:custom_domain)
      |> Map.fetch!(:custom_domain)
      |> then(&(&1 && &1.hostname))

  @doc """
  The link's page: on its team domain when it has one, on the main site
  otherwise. Team domains use the main site's scheme and port, so dev serves
  `http://links.localhost:3000`.
  """
  @spec page_url(ShortLink.t()) :: String.t()
  def page_url(%ShortLink{} = link) do
    origin =
      case host(link) do
        nil -> Phemera.Auth.origin()
        host -> URI.parse(Phemera.Auth.origin()) |> Map.put(:host, host) |> URI.to_string()
      end

    "#{origin}/s/#{link.code}"
  end

  @doc """
  Runs with the expire job: refreshes domains that aren't active yet, and
  removes ones that never verified within #{@pending_days} days and that no
  link uses.
  """
  @spec refresh_pending() :: :ok
  def refresh_pending do
    cutoff = DateTime.add(DateTime.utc_now(), -@pending_days * 86_400)

    from(domain in Domain, where: domain.status != "active" or domain.ssl_status != "active")
    |> Repo.all()
    |> Enum.map(&refresh/1)
    |> Enum.filter(&(not active?(&1) and DateTime.before?(&1.inserted_at, cutoff)))
    |> Enum.reject(&in_use?/1)
    |> Enum.each(fn domain ->
      with :ok <- CustomHostnames.delete(domain.cloudflare_id), do: Repo.delete!(domain)
    end)
  end

  @doc """
  Cloudflare IDs of the team with `team_id:`, or of the team `owner_id:` owns.
  Collect them before deleting a team or its owner, whose rows cascade to the
  domain, then pass them to `delete_hostnames/1`.
  """
  @spec cloudflare_ids(team_id: Ecto.UUID.t()) :: [String.t()]
  @spec cloudflare_ids(owner_id: Ecto.UUID.t()) :: [String.t()]
  def cloudflare_ids(team_id: team_id),
    do: ids_query() |> where([domain], domain.team_id == ^team_id) |> Repo.all()

  def cloudflare_ids(owner_id: owner_id) do
    ids_query()
    |> join(:inner, [domain], team in Team, on: team.id == domain.team_id)
    |> where([_domain, team], team.owner_id == ^owner_id)
    |> Repo.all()
  end

  @doc "Deletes Cloudflare hostnames. Best effort: failures are logged."
  @spec delete_hostnames([String.t()]) :: :ok
  def delete_hostnames(ids) do
    for id <- ids do
      with {:error, reason} <- CustomHostnames.delete(id) do
        Logger.warning("Custom hostname #{id} delete failed: #{inspect(reason)}")
      end
    end

    :ok
  end

  @doc "The domain as the settings panel sees it."
  @spec json(Domain.t() | nil) :: map() | nil
  def json(nil), do: nil

  def json(%Domain{} = domain) do
    %{
      hostname: domain.hostname,
      primary: domain.primary,
      status: display_status(domain),
      errors: Map.get(domain.verification, "errors", []),
      txt: Map.get(domain.verification, "txt")
    }
  end

  @doc "What the panel needs to explain the setup."
  @spec setup() :: map()
  def setup, do: %{target: CustomHostnames.target()}

  @doc """
  The hostname as typed, lowercased and stripped of a scheme, path or
  trailing dot. Refuses apex domains, reserved hosts and the website's own
  domain.
  """
  @spec normalize(term()) ::
          {:ok, String.t()} | {:error, :invalid_hostname | :reserved_hostname | :apex_domain}
  def normalize(hostname) when is_binary(hostname) do
    hostname =
      hostname
      |> String.trim()
      |> String.downcase()
      |> String.replace(~r/^https?:\/\//u, "")
      |> String.replace(~r/[\/?#].*$/u, "")
      |> String.trim_trailing(".")

    labels = String.split(hostname, ".")

    cond do
      local_dev_host?(hostname, labels) -> {:ok, hostname}
      not valid_labels?(hostname, labels) -> {:error, :invalid_hostname}
      reserved?(hostname) -> {:error, :reserved_hostname}
      apex?(labels) -> {:error, :apex_domain}
      true -> {:ok, hostname}
    end
  end

  def normalize(_hostname), do: {:error, :invalid_hostname}

  defp create(team, hostname) do
    case CustomHostnames.create(hostname) do
      {:ok, created} ->
        %Domain{
          team_id: team.id,
          hostname: hostname,
          primary: count(team) == 0,
          cloudflare_id: created.id,
          status: created.status,
          ssl_status: created.ssl_status,
          verification: created.verification
        }
        |> Ecto.Changeset.change()
        |> Ecto.Changeset.unique_constraint(:hostname)
        |> Ecto.Changeset.unique_constraint(:team_id, name: :custom_domains_team_primary_index)
        |> Repo.insert()
        |> case do
          {:ok, domain} ->
            {:ok, domain}

          {:error, changeset} ->
            CustomHostnames.delete(created.id)

            if Keyword.has_key?(changeset.errors, :team_id),
              do: {:error, :busy},
              else: {:error, :hostname_taken}
        end

      {:error, {:status, _status, messages}} when messages != [] ->
        {:error, {:rejected, Enum.join(messages, " ")}}

      {:error, reason} ->
        Logger.warning("Custom hostname create failed: #{inspect(reason)}")
        {:error, :cloudflare_unavailable}
    end
  end

  defp check_available(team, hostname) do
    case by_hostname(hostname) do
      %Domain{team_id: team_id} when team_id != team.id -> {:error, :hostname_taken}
      _mine_or_free -> :ok
    end
  end

  defp check_allowance(team) do
    case allowance(team) do
      0 -> {:error, :plan_required}
      allowed -> if count(team) < allowed, do: :ok, else: {:error, {:limit_reached, allowed}}
    end
  end

  defp delete_domain(domain) do
    case CustomHostnames.delete(domain.cloudflare_id) do
      :ok ->
        Repo.delete!(domain)
        if domain.primary, do: promote_oldest(domain.team_id)
        {:ok, nil}

      {:error, reason} ->
        Logger.warning("Custom hostname delete failed: #{inspect(reason)}")
        {:error, :cloudflare_unavailable}
    end
  end

  defp promote_oldest(team_id) do
    from(domain in Domain,
      where: domain.team_id == ^team_id,
      order_by: [asc: domain.inserted_at],
      limit: 1
    )
    |> Repo.one()
    |> case do
      nil -> :ok
      next -> next |> Ecto.Changeset.change(primary: true) |> Repo.update!()
    end
  end

  defp domain_plans, do: Enum.filter(Plans.names(), &(Plans.limits(&1).custom_domains > 0))

  defp maybe_refresh(nil), do: nil

  defp maybe_refresh(%Domain{} = domain) do
    stale? =
      DateTime.diff(DateTime.utc_now(), domain.updated_at) >= @refresh_interval_seconds

    if not active?(domain) and stale?, do: refresh(domain), else: domain
  end

  defp active?(%Domain{status: "active", ssl_status: "active"}), do: true
  defp active?(_domain), do: false

  defp display_status(%Domain{} = domain) do
    cond do
      active?(domain) -> "active"
      domain.status in ~w(blocked moved deleted) -> "failed"
      true -> "pending"
    end
  end

  defp in_use?(domain),
    do: Repo.exists?(from link in ShortLink, where: link.custom_domain_id == ^domain.id)

  defp moved(link), do: {:error, {:moved, page_url(link)}}

  defp origin_host(origin) do
    case URI.parse(origin) do
      %URI{host: host} when is_binary(host) -> String.downcase(host)
      _other -> nil
    end
  end

  defp valid_labels?(hostname, labels),
    do: byte_size(hostname) <= @max_length and Enum.all?(labels, &Regex.match?(@label, &1))

  defp reserved?(hostname) do
    Enum.any?([website_domain() | @reserved], fn reserved ->
      hostname == reserved or String.ends_with?(hostname, "." <> reserved)
    end)
  end

  defp apex?(labels) do
    suffix = labels |> Enum.take(-2) |> Enum.join(".")
    registrable = if suffix in @two_label_suffixes, do: 3, else: 2
    length(labels) <= registrable or String.match?(List.last(labels), ~r/^\d+$/u)
  end

  defp local_dev_host?(hostname, labels) do
    CustomHostnames.local?() and String.ends_with?(hostname, ".localhost") and
      valid_labels?(hostname, labels)
  end

  defp website_domain, do: Application.get_env(:phemera, :website_domain, "phemera.link")

  defp ids_query,
    do:
      from(domain in Domain,
        where: not is_nil(domain.cloudflare_id),
        select: domain.cloudflare_id
      )

  defp domains(%Team{id: team_id}),
    do:
      Repo.all(
        from domain in Domain,
          where: domain.team_id == ^team_id,
          order_by: [desc: domain.primary, asc: domain.inserted_at]
      )

  defp team_domain(team, hostname) when is_binary(hostname),
    do: Repo.get_by(Domain, team_id: team.id, hostname: String.downcase(String.trim(hostname)))

  defp team_domain(_team, _hostname), do: nil

  defp owned_team(user) do
    case Teams.membership(user) do
      {team, "owner"} -> {:ok, team}
      {_team, _role} -> {:error, :not_owner}
      nil -> {:error, :no_team}
    end
  end

  defp access("owner"), do: :owner
  defp access(_role), do: :member
end
