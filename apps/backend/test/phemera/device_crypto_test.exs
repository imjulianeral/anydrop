defmodule Phemera.DeviceCryptoTest do
  use ExUnit.Case, async: true

  alias Phemera.DeviceCrypto

  @fixture "test/fixtures/browser_sealed.json" |> File.read!() |> Jason.decode!()

  test "opens a message the browser sealed to this device" do
    key = Base.decode64!(@fixture["server_private_key"])

    assert DeviceCrypto.open_text(@fixture["text"]["secret"], @fixture["text"]["body"], key) ==
             {:ok, @fixture["text_plaintext"]}
  end

  test "opens a file the browser sealed, with its name and type" do
    key = Base.decode64!(@fixture["server_private_key"])
    ciphertext = Base.decode64!(@fixture["file"]["ciphertext"])

    assert DeviceCrypto.open_file(@fixture["file"]["secret"], ciphertext, key) ==
             {:ok,
              %{
                filename: @fixture["file_name"],
                content_type: @fixture["file_type"],
                bytes: @fixture["file_plaintext"]
              }}
  end

  test "round-trips, and only the recipient's key opens it" do
    {public_key, private_key} = DeviceCrypto.generate_key_pair()
    {_other_public, other_private} = DeviceCrypto.generate_key_pair()

    {:ok, secret, body} = DeviceCrypto.seal_text("hi", public_key)
    assert DeviceCrypto.open_text(secret, body, private_key) == {:ok, "hi"}
    assert DeviceCrypto.open_text(secret, body, other_private) == :error

    {:ok, secret, ciphertext} = DeviceCrypto.seal_file("a.bin", "", <<0, 1, 2>>, public_key)

    assert {:ok, %{filename: "a.bin", bytes: <<0, 1, 2>>}} =
             DeviceCrypto.open_file(secret, ciphertext, private_key)

    {:ok, text_secret, text_body} = DeviceCrypto.seal_text("hi", public_key)

    assert DeviceCrypto.open_file(text_secret, Base.decode64!(text_body), private_key) ==
             :error
  end

  test "refuses empty or oversized messages and bad keys" do
    {public_key, _private_key} = DeviceCrypto.generate_key_pair()
    assert {:error, _} = DeviceCrypto.seal_text("  ", public_key)
    assert {:error, _} = DeviceCrypto.seal_text(String.duplicate("a", 64 * 1024 + 1), public_key)
    assert {:error, _} = DeviceCrypto.seal_text("hi", "not a key")
  end
end
