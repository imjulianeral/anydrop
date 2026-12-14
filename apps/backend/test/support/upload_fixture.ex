defmodule Phemera.UploadFixture do
  @moduledoc """
  Stores a transfer's declared number of bytes, standing in for the browser's
  upload, so completing it passes the stored-size check.
  """
  alias Phemera.ObjectStore
  alias Phemera.Repo
  alias Phemera.Sharing.Transfer

  @spec store(Transfer.t() | String.t()) :: :ok
  def store(id) when is_binary(id), do: Transfer |> Repo.get!(id) |> store()

  def store(%Transfer{r2_key: key, byte_size: size}) do
    :ok = ObjectStore.put(key, :binary.copy(<<0>>, size), "application/octet-stream")
  end
end
