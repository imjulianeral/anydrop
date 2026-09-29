defmodule Phemera.ObjectStore do
  @moduledoc false

  alias Phemera.ObjectStore.Signer

  @presign_ttl_seconds 15 * 60
  @read_length 1_000_000
  @max_single_put_bytes 5 * 1024 * 1024 * 1024 - 5 * 1024 * 1024
  # Top-level folders local storage holds. The unauthenticated local blob
  # routes only reach transfers; link designs are written by the server.
  @local_prefixes ~w(transfers link-designs)
  @blob_route_prefixes ~w(transfers)

  @spec presign_put(String.t(), keyword()) :: map()
  def presign_put(key, options) do
    content_type = Keyword.fetch!(options, :content_type)
    byte_size = Keyword.fetch!(options, :byte_size)

    case r2_config() do
      {:ok, config} ->
        if byte_size > @max_single_put_bytes do
          raise ArgumentError, "R2 uploads above 5 GiB minus 5 MiB require multipart upload"
        end

        url =
          Signer.presign(config, :put, key,
            expires: @presign_ttl_seconds,
            headers: [
              {"content-type", content_type}
            ]
          )

        %{url: url, headers: %{"Content-Type" => content_type}}

      :local ->
        %{
          url: "/api/v1/local_blobs/#{encode_key(key)}",
          headers: %{"Content-Type" => content_type}
        }
    end
  end

  @spec presign_get(String.t(), keyword()) :: String.t()
  def presign_get(key, options \\ []) do
    disposition = content_disposition(Keyword.get(options, :filename))

    case r2_config() do
      {:ok, config} ->
        query =
          if disposition do
            [{"response-content-disposition", disposition}]
          else
            []
          end

        Signer.presign(config, :get, key, expires: @presign_ttl_seconds, query: query)

      :local ->
        path = "/api/v1/local_blobs/#{encode_key(key)}"

        if Keyword.get(options, :filename) do
          path <> "?download=1"
        else
          path
        end
    end
  end

  @doc "Stores a small object from the server, through its own presigned URL."
  @spec put(String.t(), binary(), String.t()) :: :ok | {:error, term()}
  def put(key, data, content_type) when is_binary(data) do
    case r2_config() do
      {:ok, _config} ->
        %{url: url} = presign_put(key, content_type: content_type, byte_size: byte_size(data))
        request = {String.to_charlist(url), [], String.to_charlist(content_type), data}

        case :httpc.request(:put, request, [connect_timeout: 5_000, timeout: 30_000], []) do
          {:ok, {{_version, status, _reason}, _headers, _body}} when status in 200..299 -> :ok
          {:ok, {{_version, status, _reason}, _headers, _body}} -> {:error, {:status, status}}
          {:error, reason} -> {:error, reason}
        end

      :local ->
        with {:ok, path} <- local_path(key),
             :ok <- File.mkdir_p(Path.dirname(path)) do
          File.write(path, data)
        end
    end
  end

  @spec delete(String.t()) :: :ok
  def delete(key) do
    case r2_config() do
      {:ok, config} -> delete_remote(config, key)
      :local -> delete_local(key)
    end
  end

  @spec write_local(String.t(), Plug.Conn.t()) :: {:ok, Plug.Conn.t()} | {:error, term()}
  def write_local(key, conn) do
    with {:ok, path} <- local_path(key, @blob_route_prefixes),
         :ok <- File.mkdir_p(Path.dirname(path)),
         {:ok, file} <- File.open(path, [:write, :binary]) do
      try do
        copy_request_body(conn, file)
      after
        File.close(file)
      end
    end
  end

  @spec local_file(String.t(), [String.t()]) :: {:ok, String.t()} | {:error, term()}
  def local_file(key, prefixes \\ @blob_route_prefixes) do
    with {:ok, path} <- local_path(key, prefixes),
         true <- File.regular?(path) do
      {:ok, path}
    else
      false -> {:error, :not_found}
      error -> error
    end
  end

  defp copy_request_body(conn, file) do
    case Plug.Conn.read_body(conn,
           length: @read_length,
           read_length: @read_length,
           read_timeout: 60_000
         ) do
      {:ok, chunk, next_conn} ->
        :ok = IO.binwrite(file, chunk)
        {:ok, next_conn}

      {:more, chunk, next_conn} ->
        :ok = IO.binwrite(file, chunk)
        copy_request_body(next_conn, file)

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp delete_local(key) do
    with {:ok, path} <- local_path(key),
         true <- File.exists?(path) do
      File.rm(path)
      :ok
    else
      _not_present -> :ok
    end
  end

  defp delete_remote(config, key) do
    {url, headers} = Signer.signed_delete(config, key)

    request = {
      String.to_charlist(url),
      Enum.map(headers, fn {name, value} ->
        {String.to_charlist(name), String.to_charlist(value)}
      end)
    }

    _response = :httpc.request(:delete, request, [connect_timeout: 5_000, timeout: 5_000], [])
    :ok
  rescue
    _error -> :ok
  end

  defp local_path(key, prefixes \\ @local_prefixes) do
    segments = String.split(key, "/", trim: false)
    safe_segments = Enum.all?(segments, &safe_segment?/1)

    if safe_segments and List.first(segments) in prefixes do
      root = Application.get_env(:phemera, :storage_path, Path.expand("tmp/storage"))
      path = Path.join([root | segments]) |> Path.expand()

      if String.starts_with?(path, root <> "/"), do: {:ok, path}, else: {:error, :invalid_key}
    else
      {:error, :invalid_key}
    end
  end

  defp safe_segment?(segment),
    do: segment not in ["", ".", ".."] and not String.contains?(segment, <<0>>)

  defp encode_key(key), do: URI.encode(key, &URI.char_unreserved?/1)

  defp content_disposition(filename) when is_binary(filename) and filename != "" do
    safe = filename |> Path.basename() |> String.replace(~r/["\\]/u, "_")
    ~s(attachment; filename="#{safe}")
  end

  defp content_disposition(_filename), do: nil

  def r2_config do
    config = Application.get_env(:phemera, :r2, %{})

    keys = [:access_key_id, :secret_access_key, :bucket, :endpoint]

    if Enum.all?(keys, fn key -> present?(Map.get(config, key)) end) do
      {:ok, config}
    else
      :local
    end
  end

  defp present?(value), do: is_binary(value) and value != ""
end
