defmodule Phemera.MixProject do
  use Mix.Project

  def project do
    [
      app: :phemera,
      version: "0.1.0",
      elixir: "~> 1.18",
      elixirc_paths: elixirc_paths(Mix.env()),
      start_permanent: Mix.env() == :prod,
      deps: deps(),
      aliases: aliases()
    ]
  end

  def application do
    [
      mod: {Phemera.Application, []},
      extra_applications: [:crypto, :inets, :logger, :public_key, :runtime_tools, :ssl, :xmerl]
    ]
  end

  defp elixirc_paths(:test), do: ["lib", "test/support"]
  defp elixirc_paths(_env), do: ["lib"]

  defp deps do
    [
      {:argon2_elixir, "~> 5.0"},
      {:assent, "~> 0.4.0"},
      {:bandit, "~> 1.14"},
      {:certifi, "~> 2.18"},
      {:ecto_sql, "~> 3.14"},
      {:jason, "~> 1.4"},
      {:phoenix, "~> 1.8.16"},
      {:phoenix_ecto, "~> 4.7"},
      {:postgrex, ">= 0.0.0"},
      {:swoosh, "~> 1.29"},
      {:ssl_verify_fun, "~> 1.1"},
      {:websock_adapter, "~> 0.6"},
      {:wax_, "~> 0.7.0"}
    ]
  end

  defp aliases do
    [
      setup: ["deps.get", "ecto.setup"],
      "ecto.setup": ["ecto.create", "ecto.migrate"],
      "ecto.reset": ["ecto.drop", "ecto.setup"],
      test: ["ecto.create --quiet", "ecto.migrate --quiet", "test"]
    ]
  end
end
