defmodule Phemera.Auth.Throttle do
  @moduledoc """
  Counts attempts per bucket in a fixed window, in PostgreSQL so the count
  survives restarts and is shared by every instance.

  Buckets are stored as digests, so the table never holds an email address or
  a network address in the clear.
  """
  use Ecto.Schema
  import Ecto.Query

  alias Phemera.Accounts
  alias Phemera.Repo

  @primary_key {:key, :string, autogenerate: false}
  schema "auth_throttles" do
    field :count, :integer
    field :expires_at, :utc_datetime_usec
  end

  @doc """
  Records one attempt. Returns `{:error, :rate_limited}` once the bucket has
  had more than `limit` attempts inside the last `seconds`.
  """
  @spec hit(String.t(), pos_integer(), pos_integer()) :: :ok | {:error, :rate_limited}
  def hit(bucket, limit, seconds) do
    now = DateTime.utc_now()
    expires_at = DateTime.add(now, seconds)

    restart =
      from t in __MODULE__,
        update: [
          set: [
            count:
              fragment(
                "CASE WHEN ? <= ? THEN 1 ELSE ? + 1 END",
                t.expires_at,
                type(^now, :utc_datetime_usec),
                t.count
              ),
            expires_at:
              fragment(
                "CASE WHEN ? <= ? THEN ? ELSE ? END",
                t.expires_at,
                type(^now, :utc_datetime_usec),
                type(^expires_at, :utc_datetime_usec),
                t.expires_at
              )
          ]
        ]

    {1, [%{count: count}]} =
      Repo.insert_all(
        __MODULE__,
        [%{key: key(bucket), count: 1, expires_at: expires_at}],
        on_conflict: restart,
        conflict_target: :key,
        returning: [:count]
      )

    if count > limit, do: {:error, :rate_limited}, else: :ok
  end

  @doc "Whether a bucket is already past `limit` in its current window, without counting."
  @spec blocked?(String.t(), pos_integer()) :: boolean()
  def blocked?(bucket, limit) do
    Repo.exists?(
      from t in __MODULE__,
        where: t.key == ^key(bucket) and t.count > ^limit and t.expires_at > ^DateTime.utc_now()
    )
  end

  @doc "Forgets a bucket, such as failed sign-ins after a correct password."
  @spec reset(String.t()) :: :ok
  def reset(bucket) do
    Repo.delete_all(from t in __MODULE__, where: t.key == ^key(bucket))
    :ok
  end

  @spec prune() :: non_neg_integer()
  def prune do
    {count, _rows} =
      Repo.delete_all(from t in __MODULE__, where: t.expires_at <= ^DateTime.utc_now())

    count
  end

  defp key(bucket), do: Accounts.digest(bucket)
end
