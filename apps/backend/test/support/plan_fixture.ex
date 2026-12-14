defmodule Phemera.PlanFixture do
  @moduledoc false

  alias Phemera.Accounts.Device
  alias Phemera.Auth.User
  alias Phemera.Repo

  @doc """
  Turns the plan feature rules on for the calling test. They are open by
  default in tests (config/test.exs); the switch lives in the test's own
  process, so async tests don't affect each other.
  """
  @spec enforce() :: :ok
  def enforce do
    Process.put(:phemera_plan_features, :enforce)
    :ok
  end

  @doc "Saves the device to a new account on `plan`, so its uploads get that plan's limits."
  @spec on_plan(Device.t(), String.t()) :: Device.t()
  def on_plan(%Device{} = device, plan) do
    user = Repo.insert!(%User{name: "Plan #{plan}", plan: plan})
    device |> Ecto.Changeset.change(user_id: user.id) |> Repo.update!()
  end
end
