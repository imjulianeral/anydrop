defmodule Phemera.Backoffice do
  @moduledoc """
  Figures for the operators' backoffice: accounts, paid plans, revenue and how
  much the product is used. Everything here reads; nothing changes an account.

  Two revenue figures, which answer different questions:

    * Recurring revenue is what live subscriptions bill at list price. A
      yearly plan counts a twelfth each month. Discounts don't show in it.
    * Revenue collected is what Creem's paid transactions took in
      (`Phemera.Billing.Invoice`). Refunds are not subtracted.

  Enterprise contracts are billed outside Creem and appear in neither.
  Usage figures come from the daily counters (`Phemera.Usage`), which hold
  numbers only, so nothing here can show what anyone shared.
  """
  import Ecto.Query

  alias Phemera.Accounts.Device
  alias Phemera.Auth.Identity
  alias Phemera.Auth.Passkey
  alias Phemera.Auth.User
  alias Phemera.Billing.Invoice
  alias Phemera.Billing.Creem
  alias Phemera.Billing.Subscription
  alias Phemera.CustomDomains.Domain
  alias Phemera.Moderation.Event
  alias Phemera.Plans
  alias Phemera.Repo
  alias Phemera.Sharing.ShortLink
  alias Phemera.Sharing.Transfer
  alias Phemera.Teams.Member
  alias Phemera.Teams.Team

  @ranges [7, 30, 90, 365]
  @default_range 30
  @plans ~w(free pro team multi_team enterprise)
  @granting ~w(active trialing past_due scheduled_cancel)
  @billed ~w(active past_due scheduled_cancel)
  @live_transfers ~w(pending uploaded delivered)
  @currency "usd"
  @recent 8
  @page_size 25
  @max_search_bytes 120

  @doc "Everything the overview page shows, for the last `days` days."
  @spec overview(map()) :: map()
  def overview(params) do
    days = parse_days(params["days"])
    today = Date.utc_today()
    start = Date.add(today, 1 - days)
    previous_start = Date.add(start, -days)
    subscriptions = subscription_rows()

    %{
      days: days,
      generated_at: DateTime.utc_now(),
      users: users_summary(start, previous_start),
      subscriptions: subscriptions_summary(subscriptions),
      revenue: revenue_summary(subscriptions, start, previous_start),
      activity: activity_summary(start, previous_start, today),
      series: series(start, today),
      recent_signups: recent_signups(),
      recent_payments: recent_payments()
    }
  end

  @doc """
  One page of accounts, newest first. `q` matches part of a name or email
  address and `plan` keeps one plan.
  """
  @spec users(map()) :: map()
  def users(params) do
    page = parse_page(params["page"])
    query = filter_users(params["q"], params["plan"])
    total = Repo.aggregate(query, :count)

    users =
      Repo.all(
        from user in query,
          order_by: [desc: user.inserted_at, desc: user.id],
          limit: @page_size,
          offset: ^((page - 1) * @page_size)
      )

    ids = Enum.map(users, & &1.id)
    subscriptions = subscriptions_by_user(ids)
    devices = devices_by_user(ids)
    teams = teams_by_user(ids)
    methods = sign_in_methods(ids)
    paid = paid_by_user(ids)

    %{
      total: total,
      page: page,
      page_size: @page_size,
      users:
        Enum.map(users, fn user ->
          device = Map.get(devices, user.id, %{count: 0, last_seen_at: nil})

          %{
            id: user.id,
            name: user.name,
            email: user.email,
            plan: user.plan,
            operator: user.operator,
            created_at: user.inserted_at,
            sign_in: Map.get(methods, user.id, []),
            team: Map.get(teams, user.id),
            subscription: Map.get(subscriptions, user.id),
            devices: device.count,
            last_seen_at: device.last_seen_at,
            paid_cents: Map.get(paid, user.id, 0)
          }
        end)
    }
  end

  defp users_summary(start, previous_start) do
    since = day_start(start)
    previous_since = day_start(previous_start)
    total = Repo.aggregate(User, :count)
    new = Repo.aggregate(from(user in User, where: user.inserted_at >= ^since), :count)

    previous =
      Repo.aggregate(
        from(user in User,
          where: user.inserted_at >= ^previous_since and user.inserted_at < ^since
        ),
        :count
      )

    by_plan =
      Map.new(
        Repo.all(from user in User, group_by: user.plan, select: {user.plan, count(user.id)})
      )

    %{
      total: total,
      new: new,
      new_previous: previous,
      paid: by_plan |> Map.delete("free") |> Map.values() |> Enum.sum(),
      active: active_accounts(since),
      by_plan: Enum.map(@plans, &%{plan: &1, count: Map.get(by_plan, &1, 0)}),
      sign_in: %{
        google: accounts_with(from(identity in Identity, where: identity.provider == "google")),
        github: accounts_with(from(identity in Identity, where: identity.provider == "github")),
        email:
          accounts_with(
            from(identity in Identity,
              where: identity.provider == "email" and not is_nil(identity.confirmed_at)
            )
          ),
        passkey: accounts_with(Passkey)
      }
    }
  end

  defp active_accounts(since) do
    Repo.one(
      from device in Device,
        where: not is_nil(device.user_id) and device.last_seen_at >= ^DateTime.to_naive(since),
        select: count(device.user_id, :distinct)
    ) || 0
  end

  defp accounts_with(query),
    do: Repo.one(from(row in query, select: count(row.user_id, :distinct))) || 0

  defp subscription_rows do
    Repo.all(
      from subscription in Subscription,
        group_by: [
          subscription.plan,
          subscription.interval,
          subscription.status,
          subscription.cancel_at_period_end
        ],
        select: %{
          plan: subscription.plan,
          interval: subscription.interval,
          status: subscription.status,
          canceling: subscription.cancel_at_period_end,
          count: count(subscription.id),
          extra_domains: type(coalesce(sum(subscription.extra_domains), 0), :integer)
        }
    )
  end

  defp subscriptions_summary(rows) do
    live = Enum.filter(rows, &(&1.status in @granting))
    count = fn rows -> rows |> Enum.map(& &1.count) |> Enum.sum() end

    %{
      active: count.(live),
      past_due: count.(Enum.filter(rows, &(&1.status == "past_due"))),
      canceling: count.(Enum.filter(live, & &1.canceling)),
      ended: count.(Enum.reject(rows, &(&1.status in @granting))),
      monthly: count.(Enum.filter(live, &(&1.interval == "month"))),
      yearly: count.(Enum.filter(live, &(&1.interval == "year"))),
      by_plan:
        Enum.map(Plans.paid(), fn plan ->
          of_plan = Enum.filter(live, &(&1.plan == plan))

          %{
            plan: plan,
            count: count.(of_plan),
            mrr_cents: of_plan |> Enum.filter(&(&1.status in @billed)) |> monthly_cents()
          }
        end)
    }
  end

  defp revenue_summary(subscriptions, start, previous_start) do
    since = day_start(start)
    previous_since = day_start(previous_start)
    monthly = subscriptions |> Enum.filter(&(&1.status in @billed)) |> monthly_amount()

    %{
      currency: @currency,
      collecting: not Creem.local?(),
      mrr_cents: round(monthly),
      arr_cents: round(monthly * 12),
      total_cents: collected(invoices()),
      period_cents: collected(from(invoice in invoices(), where: invoice.paid_at >= ^since)),
      previous_cents:
        collected(
          from(invoice in invoices(),
            where: invoice.paid_at >= ^previous_since and invoice.paid_at < ^since
          )
        ),
      payments: Repo.aggregate(invoices(), :count)
    }
  end

  defp invoices, do: from(invoice in Invoice, where: invoice.currency == @currency)

  defp collected(query),
    do: Repo.one(from(invoice in query, select: type(sum(invoice.amount_paid), :integer))) || 0

  defp monthly_cents(rows), do: rows |> monthly_amount() |> round()

  defp monthly_amount(rows) do
    catalog = Plans.catalog()
    prices = Map.new(catalog.plans, &{&1.id, &1.prices})

    rows
    |> Enum.map(fn row ->
      plan = per_month(prices[row.plan], row.interval) * row.count
      extra = per_month(catalog.extra_domain, row.interval) * row.extra_domains
      plan + extra
    end)
    |> Enum.sum()
  end

  defp per_month(%{month: month}, "month"), do: month
  defp per_month(%{year: year}, "year"), do: year / 12
  defp per_month(_prices, _interval), do: 0

  defp activity_summary(start, previous_start, today) do
    since = DateTime.to_naive(day_start(start))
    now = Phemera.Time.now()

    %{
      current: usage_totals(start, today),
      previous: usage_totals(previous_start, Date.add(start, -1)),
      devices: %{
        total: Repo.aggregate(Device, :count),
        saved: Repo.aggregate(from(device in Device, where: not is_nil(device.user_id)), :count),
        active:
          Repo.aggregate(from(device in Device, where: device.last_seen_at >= ^since), :count)
      },
      teams: Repo.aggregate(Team, :count),
      team_members: Repo.aggregate(Member, :count),
      custom_domains: Repo.aggregate(Domain, :count),
      live_links:
        Repo.aggregate(
          from(link in ShortLink, where: is_nil(link.expires_at) or link.expires_at > ^now),
          :count
        ),
      live_storage_bytes:
        Repo.one(
          from transfer in Transfer,
            where: transfer.kind == "file" and transfer.status in @live_transfers,
            where: transfer.expires_at > ^now,
            select: type(coalesce(sum(transfer.byte_size), 0), :integer)
        ) || 0,
      blocked: Repo.aggregate(from(event in Event, where: event.created_at >= ^since), :count)
    }
  end

  defp usage_totals(from, to) do
    totals =
      Map.new(
        Repo.all(
          from row in "usage_daily",
            where: row.day >= ^from and row.day <= ^to,
            group_by: row.metric,
            select: {row.metric, {type(sum(row.count), :integer), type(sum(row.bytes), :integer)}}
        )
      )

    count = fn metric -> totals |> Map.get(metric, {0, 0}) |> elem(0) end

    %{
      links_created: count.("created"),
      views: count.("view"),
      downloads: count.("download"),
      sends: count.("sent"),
      bytes_sent: totals |> Map.get("sent", {0, 0}) |> elem(1)
    }
  end

  defp series(start, today) do
    since = day_start(start)

    signups =
      Map.new(
        Repo.all(
          from user in User,
            where: user.inserted_at >= ^since,
            group_by: fragment("date(?)", user.inserted_at),
            select: {fragment("date(?)", user.inserted_at), count(user.id)}
        )
      )

    revenue =
      Map.new(
        Repo.all(
          from invoice in invoices(),
            where: invoice.paid_at >= ^since,
            group_by: fragment("date(?)", invoice.paid_at),
            select:
              {fragment("date(?)", invoice.paid_at), type(sum(invoice.amount_paid), :integer)}
        )
      )

    usage =
      Repo.all(
        from row in "usage_daily",
          where: row.day >= ^start and row.day <= ^today,
          where: row.metric in ["sent", "created", "view"],
          group_by: [row.day, row.metric],
          select: {row.day, row.metric, type(sum(row.count), :integer)}
      )
      |> Map.new(fn {day, metric, count} -> {{day, metric}, count} end)

    Enum.map(Date.range(start, today), fn day ->
      %{
        date: day,
        signups: Map.get(signups, day, 0),
        revenue_cents: Map.get(revenue, day, 0),
        sends: Map.get(usage, {day, "sent"}, 0),
        links_created: Map.get(usage, {day, "created"}, 0),
        views: Map.get(usage, {day, "view"}, 0)
      }
    end)
  end

  defp recent_signups do
    Repo.all(
      from user in User,
        order_by: [desc: user.inserted_at, desc: user.id],
        limit: @recent,
        select: %{
          id: user.id,
          name: user.name,
          email: user.email,
          plan: user.plan,
          created_at: user.inserted_at
        }
    )
  end

  defp recent_payments do
    Repo.all(
      from invoice in invoices(),
        left_join: user in User,
        on: user.id == invoice.user_id,
        order_by: [desc: invoice.paid_at, desc: invoice.id],
        limit: @recent,
        select: %{
          id: invoice.id,
          amount_cents: invoice.amount_paid,
          paid_at: invoice.paid_at,
          user_id: user.id,
          name: user.name,
          email: user.email,
          plan: user.plan
        }
    )
  end

  defp filter_users(search, plan) do
    query = from(user in User)
    query = if plan in @plans, do: where(query, [user], user.plan == ^plan), else: query

    case search_pattern(search) do
      nil ->
        query

      pattern ->
        where(query, [user], ilike(user.name, ^pattern) or ilike(user.email, ^pattern))
    end
  end

  defp search_pattern(search) when is_binary(search) do
    case search |> String.trim() |> String.slice(0, @max_search_bytes) do
      "" -> nil
      text -> "%" <> String.replace(text, ~r/[\\%_]/, &("\\" <> &1)) <> "%"
    end
  end

  defp search_pattern(_search), do: nil

  defp subscriptions_by_user([]), do: %{}

  defp subscriptions_by_user(ids) do
    Map.new(
      Repo.all(from subscription in Subscription, where: subscription.user_id in ^ids),
      fn subscription ->
        {subscription.user_id,
         %{
           plan: subscription.plan,
           interval: subscription.interval,
           status: subscription.status,
           extra_domains: subscription.extra_domains,
           current_period_end: subscription.current_period_end,
           cancel_at_period_end: subscription.cancel_at_period_end
         }}
      end
    )
  end

  defp devices_by_user([]), do: %{}

  defp devices_by_user(ids) do
    Map.new(
      Repo.all(
        from device in Device,
          where: device.user_id in ^ids,
          group_by: device.user_id,
          select: {device.user_id, count(device.id), max(device.last_seen_at)}
      ),
      fn {user_id, count, last_seen_at} ->
        {user_id, %{count: count, last_seen_at: utc(last_seen_at)}}
      end
    )
  end

  defp teams_by_user([]), do: %{}

  defp teams_by_user(ids) do
    Map.new(
      Repo.all(
        from member in Member,
          join: team in Team,
          on: team.id == member.team_id,
          where: member.user_id in ^ids,
          select: {member.user_id, %{name: team.name, role: member.role}}
      )
    )
  end

  defp sign_in_methods([]), do: %{}

  defp sign_in_methods(ids) do
    identities =
      Repo.all(
        from identity in Identity,
          where: identity.user_id in ^ids,
          where: identity.provider != "email" or not is_nil(identity.confirmed_at),
          select: {identity.user_id, identity.provider}
      )

    passkeys =
      Repo.all(
        from passkey in Passkey,
          where: passkey.user_id in ^ids,
          distinct: true,
          select: {passkey.user_id, "passkey"}
      )

    Enum.group_by(identities ++ passkeys, &elem(&1, 0), &elem(&1, 1))
  end

  defp paid_by_user([]), do: %{}

  defp paid_by_user(ids) do
    Map.new(
      Repo.all(
        from invoice in invoices(),
          where: invoice.user_id in ^ids,
          group_by: invoice.user_id,
          select: {invoice.user_id, type(sum(invoice.amount_paid), :integer)}
      )
    )
  end

  defp parse_days(value) when is_binary(value) do
    case Integer.parse(value) do
      {days, ""} when days in @ranges -> days
      _other -> @default_range
    end
  end

  defp parse_days(_value), do: @default_range

  defp parse_page(value) when is_binary(value) do
    case Integer.parse(value) do
      {page, ""} when page >= 1 and page <= 100_000 -> page
      _other -> 1
    end
  end

  defp parse_page(_value), do: 1

  defp day_start(day), do: DateTime.new!(day, ~T[00:00:00.000000], "Etc/UTC")

  defp utc(nil), do: nil
  defp utc(%NaiveDateTime{} = time), do: DateTime.from_naive!(time, "Etc/UTC")
end
