defmodule Phemera.Billing do
  @moduledoc """
  Paid plans through Creem, the merchant of record. Checkout starts a
  subscription; changing plan later upgrades that subscription in place, so
  a person never holds two plans. Creem's customer portal handles payment
  methods, invoices and cancellation.

  A Creem subscription holds one product, so the extra domains a Multi Team
  owner buys are a second subscription to the extra-domain product, one
  unit per domain. Its ID and units live on the same `Billing.Subscription`
  row as the plan.

  Creem is the source of truth: the Api Worker verifies each webhook and
  passes the subscription ID to `/internal/billing/creem`, and `sync/2`
  fetches the subscription fresh, so events arriving out of order can't
  leave a stale plan behind. `users.plan` holds the plan it grants.

  Paid transactions arrive the same way and are kept as `Billing.Invoice`
  rows, which is where the backoffice reads revenue from.
  """
  import Ecto.Query, only: [from: 2]

  require Logger

  alias Phemera.Auth
  alias Phemera.Auth.User
  alias Phemera.Billing.Creem
  alias Phemera.Billing.Invoice
  alias Phemera.Billing.Subscription
  alias Phemera.CustomDomains
  alias Phemera.Plans
  alias Phemera.Repo
  alias Phemera.Teams

  @granting ~w(active trialing past_due scheduled_cancel)
  @intervals ~w(month year)

  @spec subscription(User.t()) :: Subscription.t() | nil
  def subscription(%User{id: id}), do: Repo.get_by(Subscription, user_id: id)

  @doc "Extra domains the team's owner bought on top of the plan."
  @spec extra_domains(Ecto.UUID.t()) :: non_neg_integer()
  def extra_domains(owner_id) do
    Repo.one(
      from subscription in Subscription,
        where: subscription.user_id == ^owner_id and subscription.status in @granting,
        select: subscription.extra_domains
    ) || 0
  end

  @doc "Everything the plan panel shows."
  @spec summary(User.t()) :: map()
  def summary(%User{} = user) do
    user
    |> Plans.summary()
    |> Map.merge(%{
      subscription: subscription_json(subscription(user)),
      catalog: Plans.catalog(),
      domains: domains_json(user),
      local: Creem.local?()
    })
  end

  @doc """
  Moves the person to a paid plan. Without a subscription this returns a
  Creem checkout URL to send them to; with one, the change happens in place
  and there is no URL.
  """
  @spec checkout(User.t(), term(), term()) :: {:ok, String.t() | nil} | {:error, term()}
  def checkout(%User{} = user, plan, interval) do
    with :ok <- check_choice(plan, interval),
         :ok <- check_buyer(user) do
      case subscription(user) do
        %Subscription{status: status} = current when status in @granting ->
          change_plan(user, current, plan, interval)

        _none ->
          start(user, plan, interval)
      end
    end
  end

  @doc "A Creem customer portal link for the person's billing details."
  @spec portal(User.t()) :: {:ok, String.t()} | {:error, term()}
  def portal(%User{creem_customer_id: customer}) when is_binary(customer) do
    case Creem.portal_link(customer) do
      {:ok, url} -> {:ok, url}
      {:error, reason} -> creem_error(reason)
    end
  end

  def portal(_user), do: {:error, :no_billing}

  @doc """
  Sets how many domains the Multi Team owner buys on top of the plan's.
  The first purchase goes through checkout and returns its URL; later
  changes update the units in place and return nil.
  """
  @spec set_extra_domains(User.t(), term()) :: {:ok, String.t() | nil} | {:error, term()}
  def set_extra_domains(%User{} = user, count) when is_integer(count) and count >= 0 do
    with %Subscription{status: status} = current when status in @granting <- subscription(user),
         true <- Plans.limits(current.plan).extra_domains || {:error, :no_extra_domains},
         :ok <- check_domains_fit(user, Plans.limits(current.plan).custom_domains + count) do
      if current.creem_subscription_id do
        change_extra_domains(user, current, count)
      else
        current |> Ecto.Changeset.change(extra_domains: count) |> Repo.update!()
        {:ok, nil}
      end
    else
      nil -> {:error, :no_subscription}
      %Subscription{} -> {:error, :no_subscription}
      {:error, _reason} = error -> error
    end
  end

  def set_extra_domains(_user, _count), do: {:error, :invalid_count}

  @doc """
  Cancels the plan at the end of the period already paid for, as the terms
  promise, along with any extra domains. Nothing more is charged, and the
  plan stays until then. (Cancelling in Creem's own portal ends it at once.)
  Without Creem there is no paid period, so the plan ends now.
  """
  @spec cancel(User.t()) :: :ok | {:error, term()}
  def cancel(%User{} = user) do
    case subscription(user) do
      %Subscription{status: status} = current when status in @granting ->
        cond do
          current.cancel_at_period_end -> :ok
          current.creem_subscription_id -> schedule_cancellation(user, current)
          true -> end_locally(user, current)
        end

      _none ->
        {:error, :nothing_to_cancel}
    end
  end

  defp schedule_cancellation(user, current) do
    ids = Enum.filter([current.creem_subscription_id, current.creem_extra_subscription_id], & &1)

    Enum.reduce_while(ids, :ok, fn id, :ok ->
      with {:ok, creem_sub} <- remote(&Creem.cancel_subscription/2, [id, "scheduled"]),
           {:ok, _row} <- apply_subscription(creem_sub, user.id) do
        {:cont, :ok}
      else
        {:error, _reason} = error -> {:halt, error}
      end
    end)
  end

  defp end_locally(user, current) do
    current |> Ecto.Changeset.change(status: "canceled", extra_domains: 0) |> Repo.update!()
    grant(user, "free")
    :ok
  end

  @doc """
  Fetches the subscription from Creem and applies it. `user_id` is who
  checked out, from the checkout's metadata, for a customer we haven't seen
  yet. `transaction` is a payment to record.
  """
  @spec sync(String.t(), keyword()) :: {:ok, Subscription.t()} | {:error, term()}
  def sync(subscription_id, opts \\ []) when is_binary(subscription_id) do
    with {:ok, creem_sub} <- fetch(subscription_id),
         {:ok, row} <- apply_subscription(creem_sub, opts[:user_id]),
         {:ok, _invoice} <- maybe_sync_transaction(opts[:transaction], row.user_id) do
      {:ok, row}
    end
  end

  @doc """
  Stores a Creem subscription and what it grants: a plan, or a Multi Team
  plan's extra domains. Finds the person by Creem customer, or by the user
  ID checkout put in the metadata.
  """
  @spec apply_subscription(map(), String.t() | nil) ::
          {:ok, Subscription.t()} | {:error, term()}
  def apply_subscription(creem_sub, user_id \\ nil)

  def apply_subscription(%{"id" => id} = creem_sub, user_id) when is_binary(id) do
    metadata_user = get_in(creem_sub, ["metadata", "user_id"])

    with {:ok, kind} <- product_kind(creem_sub),
         %User{} = user <- find_user(ref_id(creem_sub["customer"]), user_id || metadata_user) do
      case kind do
        {:plan, plan, interval} -> apply_plan(user, creem_sub, plan, interval)
        {:extra_domains, _interval} -> apply_extra_domains(user, creem_sub)
      end
    else
      nil -> {:error, :unknown_customer}
      {:error, _reason} = error -> error
    end
  end

  def apply_subscription(_creem_sub, _user_id), do: {:error, :invalid_subscription}

  @doc "Fetches the transaction from Creem and records it if it was paid."
  @spec sync_transaction(String.t(), Ecto.UUID.t() | nil) ::
          {:ok, Invoice.t() | nil} | {:error, term()}
  def sync_transaction(transaction_id, user_id \\ nil) when is_binary(transaction_id) do
    case Creem.get_transaction(transaction_id) do
      {:ok, transaction} -> apply_transaction(transaction, user_id)
      {:error, reason} -> creem_error(reason)
    end
  end

  @doc """
  Records a paid Creem transaction for the backoffice's revenue figures.
  Applying the same one again changes nothing. Transactions that aren't
  paid, or that collected nothing, are skipped. Creem leaves the customer
  off subscription payments, so the person can come from the subscription.
  """
  @spec apply_transaction(map(), Ecto.UUID.t() | nil) ::
          {:ok, Invoice.t() | nil} | {:error, term()}
  def apply_transaction(transaction, user_id \\ nil)

  def apply_transaction(
        %{"id" => id, "status" => "paid", "currency" => currency} = transaction,
        user_id
      )
      when is_binary(id) and is_binary(currency) do
    amount = cents(transaction["amount_paid"] || transaction["amount"])

    with true <- amount > 0 || :nothing_collected,
         %User{} = user <- transaction_user(transaction, user_id) do
      attrs = %{
        user_id: user.id,
        amount_paid: amount,
        currency: String.downcase(currency),
        paid_at: transaction_paid_at(transaction)
      }

      invoice =
        case Repo.get_by(Invoice, creem_transaction_id: id) do
          nil -> Repo.insert!(struct(Invoice, Map.put(attrs, :creem_transaction_id, id)))
          existing -> existing |> Ecto.Changeset.change(attrs) |> Repo.update!()
        end

      {:ok, invoice}
    else
      :nothing_collected -> {:ok, nil}
      _unknown -> {:error, :unknown_customer}
    end
  end

  def apply_transaction(%{"id" => id}, _user_id) when is_binary(id), do: {:ok, nil}
  def apply_transaction(_transaction, _user_id), do: {:error, :invalid_transaction}

  @doc """
  Ends the person's subscriptions now, without a refund, as the terms say.
  Runs before their account is deleted, and fails if Creem can't confirm
  it: once the account is gone, nothing could stop the charges.
  """
  @spec cancel_for_deletion(User.t()) :: :ok | {:error, term()}
  def cancel_for_deletion(%User{} = user) do
    case subscription(user) do
      %Subscription{} = row ->
        [row.creem_subscription_id, row.creem_extra_subscription_id]
        |> Enum.filter(&is_binary/1)
        |> Enum.reduce_while(:ok, fn id, :ok ->
          case end_now(id) do
            :ok -> {:cont, :ok}
            {:error, _reason} = error -> {:halt, error}
          end
        end)

      nil ->
        :ok
    end
  end

  defp end_now(id) do
    case Creem.get_subscription(id) do
      {:ok, %{"status" => status}} when status in @granting ->
        case remote(&Creem.cancel_subscription/1, [id]) do
          {:ok, _canceled} ->
            :ok

          {:error, reason} = error ->
            Logger.warning("Creem subscription #{id} cancel failed: #{inspect(reason)}")
            error
        end

      {:ok, _ended} ->
        :ok

      {:error, {:creem, 404, _message}} ->
        :ok

      {:error, reason} ->
        creem_error(reason)
    end
  end

  defp start(user, plan, interval) do
    if Creem.local?() do
      upsert(user, %{
        creem_subscription_id: nil,
        status: "active",
        plan: plan,
        interval: interval,
        extra_domains: 0,
        current_period_end: nil,
        cancel_at_period_end: false
      })

      grant(user, plan)
      {:ok, return_url("success")}
    else
      with {:ok, product} <- product(plan, interval) do
        open_checkout(user, product, 1, "plan")
      end
    end
  end

  defp open_checkout(user, product, units, kind) do
    params =
      %{
        product_id: product,
        units: units,
        success_url: return_url("success"),
        metadata: %{user_id: user.id, kind: kind}
      }
      |> put_customer(user)

    case Creem.create_checkout(params) do
      {:ok, %{"checkout_url" => url}} when is_binary(url) -> {:ok, url}
      {:ok, _other} -> creem_error(:no_checkout_url)
      {:error, reason} -> creem_error(reason)
    end
  end

  defp put_customer(params, %User{creem_customer_id: id}) when is_binary(id),
    do: Map.put(params, :customer, %{id: id})

  defp put_customer(params, %User{email: email}) when is_binary(email),
    do: Map.put(params, :customer, %{email: email})

  defp put_customer(params, _user), do: params

  defp change_plan(user, current, plan, interval) do
    with :ok <- check_plan_fits(user, plan, current) do
      cond do
        current.plan == plan and current.interval == interval ->
          {:ok, nil}

        current.creem_subscription_id ->
          with {:ok, product} <- product(plan, interval),
               {:ok, upgraded} <-
                 remote(&Creem.upgrade_subscription/2, [current.creem_subscription_id, product]),
               {:ok, _row} <- apply_subscription(upgraded, user.id),
               :ok <- follow_plan(user, current, plan, interval) do
            {:ok, nil}
          end

        true ->
          extra = if Plans.limits(plan).extra_domains, do: current.extra_domains, else: 0

          current
          |> Ecto.Changeset.change(plan: plan, interval: interval, extra_domains: extra)
          |> Repo.update!()

          grant(user, plan)
          {:ok, nil}
      end
    end
  end

  defp follow_plan(_user, %Subscription{creem_extra_subscription_id: nil}, _plan, _interval),
    do: :ok

  defp follow_plan(
         user,
         %Subscription{creem_extra_subscription_id: addon} = current,
         plan,
         interval
       ) do
    result =
      cond do
        not Plans.limits(plan).extra_domains ->
          remote(&Creem.cancel_subscription/1, [addon])

        interval != current.interval ->
          with {:ok, product} <- product("extra_domain", interval),
               do: remote(&Creem.upgrade_subscription/2, [addon, product])

        true ->
          :unchanged
      end

    case result do
      :unchanged -> :ok
      {:ok, creem_sub} -> with({:ok, _row} <- apply_subscription(creem_sub, user.id), do: :ok)
      {:error, _reason} = error -> error
    end
  end

  defp change_extra_domains(
         user,
         %Subscription{creem_extra_subscription_id: nil} = current,
         count
       ) do
    if count == 0 do
      {:ok, nil}
    else
      with {:ok, product} <- product("extra_domain", current.interval) do
        open_checkout(user, product, count, "extra_domains")
      end
    end
  end

  defp change_extra_domains(user, %Subscription{creem_extra_subscription_id: addon}, count) do
    result =
      if count == 0 do
        remote(&Creem.cancel_subscription/1, [addon])
      else
        with {:ok, creem_sub} <- fetch(addon),
             %{"id" => item} <- List.first(items(creem_sub)) || {:error, :billing_unavailable} do
          remote(&Creem.set_units/3, [addon, item, count])
        end
      end

    with {:ok, creem_sub} <- result,
         {:ok, _row} <- apply_subscription(creem_sub, user.id) do
      {:ok, nil}
    end
  end

  defp check_choice(plan, interval) do
    cond do
      plan not in Plans.paid() -> {:error, :invalid_plan}
      interval not in @intervals -> {:error, :invalid_interval}
      true -> :ok
    end
  end

  defp check_buyer(%User{plan: "enterprise"}), do: {:error, :enterprise}

  defp check_buyer(user) do
    case Teams.membership(user) do
      {_team, role} when role != "owner" -> {:error, :team_member}
      _owner_or_solo -> :ok
    end
  end

  defp check_plan_fits(user, plan, current) do
    limits = Plans.limits(plan)
    extra = if limits.extra_domains, do: current.extra_domains, else: 0

    case Teams.membership(user) do
      {team, "owner"} ->
        cond do
          Teams.seats_used(team) > limits.seats ->
            {:error, {:too_many_members, limits.seats}}

          CustomDomains.count(team) > limits.custom_domains + extra ->
            {:error, {:too_many_domains, limits.custom_domains + extra}}

          true ->
            :ok
        end

      _solo ->
        :ok
    end
  end

  defp check_domains_fit(user, allowance) do
    case Teams.membership(user) do
      {team, "owner"} ->
        if CustomDomains.count(team) > allowance,
          do: {:error, {:too_many_domains, allowance}},
          else: :ok

      _other ->
        :ok
    end
  end

  defp apply_plan(user, creem_sub, plan, interval) do
    attrs = %{
      creem_subscription_id: creem_sub["id"],
      status: creem_sub["status"],
      plan: plan,
      interval: interval,
      current_period_end: period_end(creem_sub),
      cancel_at_period_end: creem_sub["status"] == "scheduled_cancel"
    }

    subscription = upsert(user, attrs)

    if subscription.status in @granting do
      grant(user, subscription.plan)
      {:ok, subscription}
    else
      grant(user, "free")
      end_extra_domains(subscription)
    end
  end

  defp end_extra_domains(%Subscription{creem_extra_subscription_id: nil} = row),
    do: {:ok, row}

  defp end_extra_domains(%Subscription{creem_extra_subscription_id: addon} = row) do
    with :ok <- end_now(addon) do
      row =
        row
        |> Ecto.Changeset.change(creem_extra_subscription_id: nil, extra_domains: 0)
        |> Repo.update!()

      {:ok, row}
    end
  end

  defp apply_extra_domains(user, creem_sub) do
    case subscription(user) do
      nil ->
        {:error, :no_plan}

      %Subscription{creem_extra_subscription_id: current} = row ->
        id = creem_sub["id"]

        changes =
          cond do
            creem_sub["status"] in @granting ->
              [creem_extra_subscription_id: id, extra_domains: units(creem_sub)]

            current in [id, nil] ->
              [creem_extra_subscription_id: nil, extra_domains: 0]

            true ->
              []
          end

        row = row |> Ecto.Changeset.change(changes) |> Repo.update!()
        unless Repo.reload!(user).plan == "enterprise", do: CustomDomains.trim_to_plan(user)
        {:ok, row}
    end
  end

  defp find_user(customer, user_id) do
    (is_binary(customer) && Repo.get_by(User, creem_customer_id: customer)) ||
      with id when is_binary(id) <- user_id,
           {:ok, id} <- Ecto.UUID.cast(id),
           %User{} = user <- Repo.get(User, id) do
        if is_binary(customer),
          do: user |> Ecto.Changeset.change(creem_customer_id: customer) |> Repo.update!(),
          else: user
      else
        _missing -> nil
      end
  end

  defp transaction_user(transaction, user_id) do
    with nil <- user_id && Repo.get(User, user_id),
         customer when is_binary(customer) <- ref_id(transaction["customer"]) do
      Repo.get_by(User, creem_customer_id: customer)
    end
  end

  defp maybe_sync_transaction(nil, _user_id), do: {:ok, nil}
  defp maybe_sync_transaction(id, user_id), do: sync_transaction(id, user_id)

  defp upsert(user, attrs) do
    case subscription(user) do
      %Subscription{creem_subscription_id: current, status: status} = existing
      when is_binary(current) and current != attrs.creem_subscription_id and
             status in @granting ->
        if attrs.status in @granting do
          existing |> Ecto.Changeset.change(attrs) |> Repo.update!()
        else
          existing
        end

      %Subscription{} = existing ->
        existing |> Ecto.Changeset.change(attrs) |> Repo.update!()

      nil ->
        Repo.insert!(struct(Subscription, Map.put(attrs, :user_id, user.id)))
    end
  end

  defp grant(%User{} = user, plan) do
    user = Repo.reload!(user)

    unless user.plan == "enterprise" do
      user |> Ecto.Changeset.change(plan: plan) |> Repo.update!()
      CustomDomains.trim_to_plan(user)
    end

    :ok
  end

  defp product_kind(creem_sub) do
    key = Creem.product_key(product_id(creem_sub)) || metadata_key(creem_sub)

    case parse_key(key) do
      {"extra_domain", interval} ->
        {:ok, {:extra_domains, interval}}

      {plan, interval} ->
        if plan in Plans.paid(), do: {:ok, {:plan, plan, interval}}, else: unknown()

      nil ->
        unknown()
    end
  end

  defp unknown, do: {:error, :unknown_product}

  defp metadata_key(%{"product" => %{"metadata" => %{"plan_key" => key}}}) when is_binary(key),
    do: key

  defp metadata_key(_creem_sub), do: nil

  defp parse_key(key) when is_binary(key) do
    case key |> String.split("_") |> Enum.reverse() do
      [interval | rest] when interval in @intervals and rest != [] ->
        {rest |> Enum.reverse() |> Enum.join("_"), interval}

      _other ->
        nil
    end
  end

  defp parse_key(_key), do: nil

  defp product_id(creem_sub) do
    ref_id(creem_sub["product"]) ||
      creem_sub |> items() |> List.first(%{}) |> Map.get("product_id")
  end

  defp ref_id(id) when is_binary(id), do: id
  defp ref_id(%{"id" => id}) when is_binary(id), do: id
  defp ref_id(_ref), do: nil

  defp items(creem_sub) do
    case creem_sub["items"] do
      items when is_list(items) -> items
      _none -> []
    end
  end

  defp units(creem_sub) do
    case creem_sub |> items() |> List.first(%{}) |> Map.get("units") do
      units when is_number(units) and units > 0 -> trunc(units)
      _none -> 1
    end
  end

  defp period_end(creem_sub) do
    with date when is_binary(date) <- creem_sub["current_period_end_date"],
         {:ok, datetime, _offset} <- DateTime.from_iso8601(date) do
      DateTime.truncate(datetime, :second)
    else
      _none -> nil
    end
  end

  defp cents(amount) when is_integer(amount), do: amount
  defp cents(amount) when is_float(amount), do: round(amount)
  defp cents(_amount), do: 0

  defp transaction_paid_at(transaction) do
    case transaction["created_at"] do
      ms when is_integer(ms) ->
        ms |> DateTime.from_unix!(:millisecond) |> DateTime.truncate(:second)

      _none ->
        DateTime.truncate(DateTime.utc_now(), :second)
    end
  end

  defp fetch(id), do: remote(&Creem.get_subscription/1, [id])

  defp remote(call, args) do
    case apply(call, args) do
      {:ok, result} -> {:ok, result}
      {:error, reason} -> creem_error(reason)
    end
  end

  defp product(plan, interval) do
    case Creem.product_id("#{plan}_#{interval}") do
      nil -> {:error, :billing_unavailable}
      product -> {:ok, product}
    end
  end

  defp creem_error({:creem, _status, message}), do: {:error, {:creem, message}}

  defp creem_error(reason) do
    Logger.warning("Creem request failed: #{inspect(reason)}")
    {:error, :billing_unavailable}
  end

  defp return_url(state), do: Auth.origin() <> "/?billing=" <> state

  defp subscription_json(nil), do: nil

  defp subscription_json(%Subscription{} = subscription) do
    %{
      plan: subscription.plan,
      interval: subscription.interval,
      status: subscription.status,
      extra_domains: subscription.extra_domains,
      current_period_end: subscription.current_period_end,
      cancel_at_period_end: subscription.cancel_at_period_end,
      managed: not is_nil(subscription.creem_subscription_id)
    }
  end

  defp domains_json(user) do
    case Teams.membership(user) do
      {team, _role} -> %{used: CustomDomains.count(team), allowed: CustomDomains.allowance(team)}
      nil -> nil
    end
  end
end
