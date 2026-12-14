defmodule Phemera.ObjectStore do
  @moduledoc false

  alias Phemera.ObjectStore.Signer

  @presign_ttl_seconds 15 * 60
  @read_length 1_000_000
  @max_single_put_bytes 5 * 1024 * 1024 * 1024 - 5 * 1024 * 1024
  @local_prefixes ~w(transfers link-designs)
  @blob_route_prefixes ~w(transfers)
  @local_grant_salt "local-blob"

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
              {"content-type", content_type},
              {"content-length", Integer.to_string(byte_size)}
            ]
          )

        %{url: url, headers: %{"Content-Type" => content_type}}

      :local ->
        %{
          url: local_url(key, %{method: "PUT", bytes: byte_size}),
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
        local_url(key, %{method: "GET"})
    end
  end

  @doc """
  The size of a stored object, or an error when it isn't there. Uploads use
  it to check that what arrived is what the plan was charged for.
  """
  @spec stored_size(String.t()) :: {:ok, non_neg_integer()} | {:error, term()}
  def stored_size(key) do
    case r2_config() do
      {:ok, config} ->
        remote_size(config, key)

      :local ->
        with {:ok, path} <- local_path(key),
             {:ok, %File.Stat{type: :regular, size: size}} <- File.stat(path) do
          {:ok, size}
        else
          _missing -> {:error, :not_found}
        end
    end
  end

  @doc """
  Checks a local blob URL's grant: the key and method it was signed for, and
  for a write the most bytes it may store. Local URLs last as long as R2's.
  """
  @spec verify_local_grant(String.t(), String.t(), term()) ::
          {:ok, map()} | {:error, :invalid_grant}
  def verify_local_grant(key, method, grant) when is_binary(grant) do
    case Phoenix.Token.verify(PhemeraWeb.Endpoint, @local_grant_salt, grant,
           max_age: @presign_ttl_seconds
         ) do
      {:ok, %{key: ^key, method: ^method} = claims} -> {:ok, claims}
      _invalid -> {:error, :invalid_grant}
    end
  end

  def verify_local_grant(_key, _method, _grant), do: {:error, :invalid_grant}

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

  @doc "Reads a small object back on the server, refusing anything over `max_bytes`."
  @spec get(String.t(), pos_integer()) :: {:ok, binary()} | {:error, term()}
  def get(key, max_bytes) do
    case r2_config() do
      {:ok, _config} ->
        url = presign_get(key)

        case :httpc.request(
               :get,
               {String.to_charlist(url), []},
               [connect_timeout: 5_000, timeout: 60_000],
               body_format: :binary
             ) do
          {:ok, {{_version, 200, _reason}, _headers, body}} when byte_size(body) <= max_bytes ->
            {:ok, body}

          {:ok, {{_version, 200, _reason}, _headers, _body}} ->
            {:error, :too_large}

          {:ok, {{_version, status, _reason}, _headers, _body}} ->
            {:error, {:status, status}}

          {:error, reason} ->
            {:error, reason}
        end

      :local ->
        with {:ok, path} <- local_path(key),
             {:ok, %File.Stat{size: size}} <- File.stat(path) do
          if size <= max_bytes, do: File.read(path), else: {:error, :too_large}
        end
    end
  end

  @doc "Reads the first `bytes` bytes of a stored object, such as an encrypted file's metadata."
  @spec read_prefix(String.t(), pos_integer()) :: {:ok, binary()} | {:error, term()}
  def read_prefix(key, bytes) when is_integer(bytes) and bytes > 0 do
    case r2_config() do
      {:ok, _config} -> read_remote_prefix(key, bytes)
      :local -> read_local_prefix(key, bytes)
    end
  end

  @spec delete(String.t()) :: :ok
  def delete(key) do
    case r2_config() do
      {:ok, config} -> delete_remote(config, key)
      :local -> delete_local(key)
    end
  end

  @doc """
  Stores a request body as a local blob, refusing more than `max_bytes`. A
  refused or failed write leaves no file behind.
  """
  @spec write_local(String.t(), Plug.Conn.t(), non_neg_integer()) ::
          {:ok, Plug.Conn.t()} | {:error, term()}
  def write_local(key, conn, max_bytes) when is_integer(max_bytes) and max_bytes >= 0 do
    with {:ok, path} <- local_path(key, @blob_route_prefixes),
         :ok <- File.mkdir_p(Path.dirname(path)),
         {:ok, file} <- File.open(path, [:write, :binary]) do
      result =
        try do
          copy_request_body(conn, file, max_bytes)
        after
          File.close(file)
        end

      with {:error, _reason} <- result, do: File.rm(path)
      result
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

  defp read_remote_prefix(key, bytes) do
    request =
      {String.to_charlist(presign_get(key)),
       [{~c"range", String.to_charlist("bytes=0-#{bytes - 1}")}]}

    case :httpc.request(:get, request, [connect_timeout: 5_000, timeout: 15_000],
           body_format: :binary
         ) do
      {:ok, {{_version, status, _reason}, _headers, body}} when status in [200, 206] ->
        {:ok, binary_part(body, 0, min(byte_size(body), bytes))}

      {:ok, {{_version, 404, _reason}, _headers, _body}} ->
        {:error, :not_found}

      {:ok, {{_version, status, _reason}, _headers, _body}} ->
        {:error, {:status, status}}

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp read_local_prefix(key, bytes) do
    with {:ok, path} <- local_path(key),
         {:ok, file} <- File.open(path, [:read, :binary]) do
      try do
        case IO.binread(file, bytes) do
          data when is_binary(data) -> {:ok, data}
          :eof -> {:ok, ""}
          {:error, reason} -> {:error, reason}
        end
      after
        File.close(file)
      end
    else
      {:error, :enoent} -> {:error, :not_found}
      error -> error
    end
  end

  defp copy_request_body(conn, file, remaining) do
    case Plug.Conn.read_body(conn,
           length: @read_length,
           read_length: @read_length,
           read_timeout: 60_000
         ) do
      {_status, chunk, _next_conn} when byte_size(chunk) > remaining ->
        {:error, :too_large}

      {:ok, chunk, next_conn} ->
        :ok = IO.binwrite(file, chunk)
        {:ok, next_conn}

      {:more, chunk, next_conn} ->
        :ok = IO.binwrite(file, chunk)
        copy_request_body(next_conn, file, remaining - byte_size(chunk))

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp local_url(key, claims) do
    grant = Phoenix.Token.sign(PhemeraWeb.Endpoint, @local_grant_salt, Map.put(claims, :key, key))
    "/api/v1/local_blobs/#{encode_key(key)}?" <> URI.encode_query(%{"grant" => grant})
  end

  defp remote_size(config, key) do
    {url, headers} = Signer.signed_request(config, :head, key)

    request =
      {String.to_charlist(url),
       Enum.map(headers, fn {name, value} -> {to_charlist(name), to_charlist(value)} end)}

    case :httpc.request(:head, request, remote_options(url), []) do
      {:ok, {{_version, 200, _reason}, response_headers, _body}} ->
        response_headers
        |> Enum.find_value(fn {name, value} ->
          if String.downcase(to_string(name)) == "content-length", do: to_string(value)
        end)
        |> parse_size()

      {:ok, {{_version, 404, _reason}, _headers, _body}} ->
        {:error, :not_found}

      {:ok, {{_version, status, _reason}, _headers, _body}} ->
        {:error, {:storage_status, status}}

      {:error, reason} ->
        {:error, reason}
    end
  end

  defp parse_size(value) when is_binary(value) do
    case Integer.parse(value) do
      {size, ""} when size >= 0 -> {:ok, size}
      _invalid -> {:error, :storage_unavailable}
    end
  end

  defp parse_size(_value), do: {:error, :storage_unavailable}

  defp remote_options("https://" <> _rest) do
    [
      connect_timeout: 5_000,
      timeout: 15_000,
      autoredirect: false,
      ssl: [
        verify: :verify_peer,
        cacerts: :public_key.cacerts_get(),
        customize_hostname_check: [
          match_fun: :public_key.pkix_verify_hostname_match_fun(:https)
        ]
      ]
    ]
  end

  defp remote_options(_url), do: [connect_timeout: 5_000, timeout: 15_000, autoredirect: false]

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
