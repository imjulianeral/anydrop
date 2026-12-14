defmodule Phemera.Expiry do
  @moduledoc """
  The expire job: ends transfers and links past their time, refreshes custom
  domains still verifying, drops old free-upload counters, and applies the
  retention periods in `Phemera.Retention`, which the privacy notice states.

  It runs here, a minute after boot and then every hour, so the backend never
  depends on an outside scheduler to keep those promises. The container
  sleeps when idle, but it wakes for any request and runs the job again then.
  `POST /internal/expire` (`PhemeraWeb.Internal.ExpireController`) runs the
  same steps on demand.
  """
  use GenServer

  require Logger

  alias Phemera.CustomDomains
  alias Phemera.Plans
  alias Phemera.Retention
  alias Phemera.Sharing

  @first_run :timer.minutes(1)
  @interval :timer.hours(1)

  @spec start_link(keyword()) :: GenServer.on_start()
  def start_link(options), do: GenServer.start_link(__MODULE__, options, name: __MODULE__)

  @doc "Runs every step of the job once."
  @spec run() :: :ok
  def run do
    :ok = Sharing.expire_stale()
    :ok = CustomDomains.refresh_pending()
    :ok = Plans.prune_free_days()
    :ok = Retention.run()
  end

  @impl true
  def init(_options) do
    Process.send_after(self(), :run, @first_run)
    {:ok, nil}
  end

  @impl true
  def handle_info(:run, state) do
    try do
      run()
    rescue
      error ->
        Logger.error("expire job failed: " <> Exception.format(:error, error, __STACKTRACE__))
    end

    Process.send_after(self(), :run, @interval)
    {:noreply, state}
  end
end
