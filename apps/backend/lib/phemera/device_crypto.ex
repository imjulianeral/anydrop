defmodule Phemera.DeviceCrypto do
  @moduledoc """
  The web app's v3 encryption for transfers between devices
  (`apps/web/src/lib/secret-crypto.ts` and `device-crypto.ts`), for devices
  whose private key the server holds: assistant devices behind the MCP server.

  A transfer gets a random 32-byte master key. The content is AES-256-GCM
  under HKDF-SHA256(master key, info "anyshare:v3:content"), and the master key
  is wrapped to the recipient's P-256 public key: ECDH with an ephemeral key,
  HKDF-SHA256 (info "anyshare:v3:wrap") and AES-256-GCM. The `anyshare:` labels
  predate the rename; changing them would break every existing transfer.
  """

  @curve :secp256r1
  @spki_prefix Base.decode16!("3059301306072A8648CE3D020106082A8648CE3D030107034200")
  @wrap_info "anyshare:v3:wrap"
  @content_info "anyshare:v3:content"
  @max_text_bytes 64 * 1024
  @max_metadata_bytes 4096

  @type private_key :: <<_::256>>

  @doc "A new P-256 key pair: the public key as base64 SPKI, the private key raw."
  @spec generate_key_pair() :: {String.t(), private_key()}
  def generate_key_pair do
    {point, private_key} = :crypto.generate_key(:ecdh, @curve)
    {Base.encode64(@spki_prefix <> point), private_key}
  end

  @doc "Encrypts a message to a device's public key, as the browser would."
  @spec seal_text(String.t(), String.t()) :: {:ok, map(), String.t()} | {:error, String.t()}
  def seal_text(body, recipient_spki) when is_binary(body) do
    if String.trim(body) == "" or byte_size(body) > @max_text_bytes or not String.valid?(body) do
      {:error, "Messages must be 1 byte to 64 KiB of text."}
    else
      with {:ok, secret, ciphertext} <- seal(body, "text", recipient_spki) do
        {:ok, secret, Base.encode64(ciphertext)}
      end
    end
  end

  @doc "Encrypts a file to a device's public key; the name travels inside."
  @spec seal_file(String.t(), String.t(), binary(), String.t()) ::
          {:ok, map(), binary()} | {:error, String.t()}
  def seal_file(filename, content_type, bytes, recipient_spki) do
    metadata = Jason.encode!(%{filename: filename, contentType: content_type})

    if byte_size(metadata) > @max_metadata_bytes do
      {:error, "This filename is too long."}
    else
      payload = <<byte_size(metadata)::32>> <> metadata <> bytes
      seal(payload, "file", recipient_spki)
    end
  end

  @doc "Decrypts a message sent to the device holding `private_key`."
  @spec open_text(map(), String.t(), private_key()) :: {:ok, String.t()} | :error
  def open_text(secret, body, private_key) do
    with {:ok, ciphertext} <- Base.decode64(body || ""),
         {:ok, plaintext} <- open(secret, ciphertext, "text", private_key),
         true <- String.valid?(plaintext) do
      {:ok, plaintext}
    else
      _invalid -> :error
    end
  end

  @doc "Decrypts a file sent to the device holding `private_key`."
  @spec open_file(map(), binary(), private_key()) ::
          {:ok, %{filename: String.t(), content_type: String.t(), bytes: binary()}} | :error
  def open_file(secret, ciphertext, private_key) do
    with {:ok, <<length::32, rest::binary>>} <- open(secret, ciphertext, "file", private_key),
         true <- length <= @max_metadata_bytes and length <= byte_size(rest),
         <<metadata::binary-size(^length), bytes::binary>> <- rest,
         {:ok, %{"filename" => name, "contentType" => type}}
         when is_binary(name) and is_binary(type) <- Jason.decode(metadata) do
      {:ok, %{filename: name, content_type: type, bytes: bytes}}
    else
      _invalid -> :error
    end
  end

  defp seal(plaintext, kind, recipient_spki) do
    with {:ok, recipient} <- public_point(recipient_spki) do
      master_key = :crypto.strong_rand_bytes(32)
      iv = :crypto.strong_rand_bytes(12)

      secret = %{
        "version" => 3,
        "kdf" => "hkdf-sha256",
        "password" => false,
        "wrap" => wrap(master_key, recipient),
        "cipher" => "aes-256-gcm",
        "iv" => Base.encode64(iv)
      }

      {ciphertext, tag} =
        :crypto.crypto_one_time_aead(
          :aes_256_gcm,
          content_key(master_key),
          iv,
          plaintext,
          additional_data(kind),
          true
        )

      {:ok, secret, ciphertext <> tag}
    else
      :error -> {:error, "That device has no valid encryption key."}
    end
  end

  defp open(
         %{
           "version" => 3,
           "kdf" => "hkdf-sha256",
           "password" => false,
           "cipher" => "aes-256-gcm",
           "iv" => iv,
           "wrap" => wrap
         },
         ciphertext,
         kind,
         private_key
       )
       when byte_size(ciphertext) >= 16 do
    with {:ok, iv} <- decode(iv, 12),
         {:ok, master_key} <- unwrap(wrap, private_key) do
      body_size = byte_size(ciphertext) - 16
      <<body::binary-size(^body_size), tag::binary-size(16)>> = ciphertext

      case :crypto.crypto_one_time_aead(
             :aes_256_gcm,
             content_key(master_key),
             iv,
             body,
             additional_data(kind),
             tag,
             false
           ) do
        plaintext when is_binary(plaintext) -> {:ok, plaintext}
        :error -> :error
      end
    end
  end

  defp open(_secret, _ciphertext, _kind, _private_key), do: :error

  defp wrap(master_key, recipient) do
    {ephemeral_point, ephemeral_private} = :crypto.generate_key(:ecdh, @curve)
    iv = :crypto.strong_rand_bytes(12)

    {ciphertext, tag} =
      :crypto.crypto_one_time_aead(
        :aes_256_gcm,
        wrapping_key(recipient, ephemeral_private),
        iv,
        master_key,
        <<>>,
        true
      )

    %{
      "alg" => "ecdh-p256-hkdf-aes-gcm",
      "ephemeral_public" => Base.encode64(@spki_prefix <> ephemeral_point),
      "iv" => Base.encode64(iv),
      "ciphertext" => Base.encode64(ciphertext <> tag)
    }
  end

  defp unwrap(
         %{"alg" => "ecdh-p256-hkdf-aes-gcm", "ephemeral_public" => spki, "iv" => iv} = wrap,
         private_key
       ) do
    with {:ok, ephemeral} <- public_point(spki),
         {:ok, iv} <- decode(iv, 12),
         {:ok, <<wrapped::binary-size(32), tag::binary-size(16)>>} <-
           decode(wrap["ciphertext"], 48) do
      case :crypto.crypto_one_time_aead(
             :aes_256_gcm,
             wrapping_key(ephemeral, private_key),
             iv,
             wrapped,
             <<>>,
             tag,
             false
           ) do
        master_key when is_binary(master_key) -> {:ok, master_key}
        :error -> :error
      end
    end
  end

  defp unwrap(_wrap, _private_key), do: :error

  defp wrapping_key(public_point, private_key) do
    :ecdh
    |> :crypto.compute_key(public_point, private_key, @curve)
    |> hkdf(@wrap_info)
  end

  defp content_key(master_key), do: hkdf(master_key, @content_info)

  defp hkdf(input, info) do
    prk = :crypto.mac(:hmac, :sha256, <<0::256>>, input)
    :crypto.mac(:hmac, :sha256, prk, info <> <<1>>)
  end

  defp additional_data(kind), do: "anyshare:secrets:3:#{kind}:hkdf-sha256:aes-256-gcm:nopw:"

  defp public_point(spki) when is_binary(spki) do
    case Base.decode64(spki) do
      {:ok, <<@spki_prefix, 4, _xy::binary-size(64)>> = der} ->
        <<_prefix::binary-size(26), point::binary>> = der
        {:ok, point}

      _invalid ->
        :error
    end
  end

  defp public_point(_spki), do: :error

  defp decode(value, bytes) when is_binary(value) do
    case Base.decode64(value) do
      {:ok, decoded} when byte_size(decoded) == bytes -> {:ok, decoded}
      _invalid -> :error
    end
  end

  defp decode(_value, _bytes), do: :error
end
