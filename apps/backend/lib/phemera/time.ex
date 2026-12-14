defmodule Phemera.Time do
  @moduledoc false

  @spec now() :: NaiveDateTime.t()
  def now do
    utc_now()
    |> DateTime.to_naive()
    |> NaiveDateTime.truncate(:second)
  end

  @spec utc_now() :: DateTime.t()
  def utc_now, do: DateTime.utc_now()

  @spec iso8601(NaiveDateTime.t() | DateTime.t() | nil) :: String.t() | nil
  def iso8601(nil), do: nil
  def iso8601(%NaiveDateTime{} = datetime), do: NaiveDateTime.to_iso8601(datetime) <> "Z"
  def iso8601(%DateTime{} = datetime), do: DateTime.to_iso8601(datetime)
end
