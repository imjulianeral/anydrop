defmodule PhemeraWeb.MCP.Tools do
  @moduledoc """
  The tools the MCP server offers. Each runs as the device whose token made
  the request, with the same rules as the REST API.

  Public message and file links are encrypted in the browser and their keys
  never reach the server, so these tools can list and measure them but never
  create or read them. Sending between devices is different: the assistant's
  device has a key pair the server holds (`Phemera.DeviceKeys`), so the
  server encrypts what it sends and decrypts what it receives.
  """

  alias Phemera.Audience
  alias Phemera.Auth
  alias Phemera.Dashboard
  alias Phemera.DeviceSharing
  alias Phemera.Errors
  alias Phemera.Sharing
  alias Phemera.Sharing.ShortLink

  @durations %{
    "1h" => 3600,
    "6h" => 21_600,
    "12h" => 43_200,
    "24h" => 86_400,
    "7d" => 604_800,
    "never" => "never"
  }
  @transfer_durations Map.delete(@durations, "never")
  @ranges [7, 30, 90, 365]
  @kinds ~w(url text file)
  @top 5
  @weekdays ~w(Mon Tue Wed Thu Fri Sat Sun)

  @code %{
    type: "string",
    pattern: "^[A-Za-z0-9]{7}$",
    description: "The 7-character code at the end of the short link, e.g. AB12CD3."
  }
  @days %{
    type: "integer",
    enum: @ranges,
    default: 30,
    description: "How many days back to look, ending today (UTC)."
  }

  @spec list() :: [map()]
  def list do
    [
      %{
        name: "create_short_link",
        title: "Create short link",
        description: """
        Shortens an http(s) URL into a Phemera short link. Unsafe URLs are refused. \
        Append ?utm_source=<where it's posted>&utm_campaign=<name> to the short URL \
        when sharing it, so the dashboard can attribute opens.\
        """,
        inputSchema: %{
          type: "object",
          properties: %{
            url: %{
              type: "string",
              description: "The destination, starting with http:// or https://."
            },
            expires_in: %{
              type: "string",
              enum: Map.keys(@durations),
              default: "6h",
              description: "How long the link works. \"never\" keeps it until deleted."
            },
            max_opens: %{
              type: "integer",
              minimum: 1,
              maximum: 100,
              description: "Stop working after this many opens. Leave out for unlimited."
            },
            password: %{
              type: "string",
              minLength: 12,
              maxLength: 1024,
              description: "Require this password before redirecting."
            }
          },
          required: ["url"],
          additionalProperties: false
        },
        annotations: %{readOnlyHint: false, destructiveHint: false, openWorldHint: false}
      },
      %{
        name: "list_short_links",
        title: "List short links",
        description:
          "Lists this device's live public links (shortened URLs, encrypted messages and files) with open counts and expiry.",
        inputSchema: %{
          type: "object",
          properties: %{
            kind: %{type: "string", enum: @kinds, description: "Only links of this kind."}
          },
          additionalProperties: false
        },
        annotations: %{readOnlyHint: true, openWorldHint: false}
      },
      %{
        name: "get_link_stats",
        title: "Get link stats",
        description: """
        Reports how one live link performed: lifetime views and downloads, plus human \
        opens, unique visitors, and the top traffic sources, countries, devices, \
        operating systems and campaigns over a period. Bots and link previews are \
        counted separately.\
        """,
        inputSchema: %{
          type: "object",
          properties: %{code: @code, days: @days},
          required: ["code"],
          additionalProperties: false
        },
        annotations: %{readOnlyHint: true, openWorldHint: false}
      },
      %{
        name: "get_dashboard",
        title: "Get dashboard",
        description: """
        Summarises this device's sharing over a period: views, downloads and links \
        created against the period before, unique visitors, bot opens, the top \
        sources, countries, devices and campaigns, the most opened links, and the \
        busiest hours (UTC).\
        """,
        inputSchema: %{
          type: "object",
          properties: %{days: @days},
          additionalProperties: false
        },
        annotations: %{readOnlyHint: true, openWorldHint: false}
      },
      %{
        name: "delete_short_link",
        title: "Delete short link",
        description:
          "Deletes one of this device's links so it stops working immediately. Can't be undone.",
        inputSchema: %{
          type: "object",
          properties: %{code: @code},
          required: ["code"],
          additionalProperties: false
        },
        annotations: %{
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: true,
          openWorldHint: false
        }
      }
    ] ++ device_tools()
  end

  @transfer_limits %{
    expires_in: %{
      type: "string",
      enum: @transfer_durations |> Map.keys() |> Enum.sort(),
      default: "6h",
      description: "How long the recipient has to open it."
    },
    max_opens: %{
      type: "integer",
      minimum: 1,
      maximum: 100,
      description: "Expire after this many opens or downloads. Leave out for unlimited."
    }
  }
  @device_id %{
    type: "string",
    description: "The recipient's id, from list_devices."
  }
  @item_id %{type: "string", description: "The item's id, from list_inbox."}

  defp device_tools do
    [
      %{
        name: "list_devices",
        title: "List devices",
        description: """
        Lists the devices this one can send to right now: devices online on the same \
        network (nearby), and the owner's and teammates' saved devices while they're \
        online. Each says whether it can receive. Calling this also makes this device \
        visible to them, so they can send back.\
        """,
        inputSchema: %{type: "object", properties: %{}, additionalProperties: false},
        annotations: %{readOnlyHint: true, openWorldHint: false}
      },
      %{
        name: "send_message",
        title: "Send message",
        description: """
        Sends a text message to another device. It arrives instantly if the device is \
        open and waits in its history otherwise. The server encrypts it to the \
        recipient, so the server sees the text.\
        """,
        inputSchema: %{
          type: "object",
          properties:
            Map.merge(@transfer_limits, %{
              device_id: @device_id,
              text: %{type: "string", minLength: 1, description: "Up to 64 KiB of text."}
            }),
          required: ["device_id", "text"],
          additionalProperties: false
        },
        annotations: %{readOnlyHint: false, destructiveHint: false, openWorldHint: false}
      },
      %{
        name: "send_file",
        title: "Send file",
        description: """
        Sends a file of up to #{div(DeviceSharing.max_file_bytes(), 1024 * 1024)} MiB to another \
        device, given as base64. Files are screened against known-harmful content lists \
        like any upload. The server encrypts it to the recipient, so the server sees \
        the file.\
        """,
        inputSchema: %{
          type: "object",
          properties:
            Map.merge(@transfer_limits, %{
              device_id: @device_id,
              filename: %{type: "string", minLength: 1, maxLength: 255},
              content_base64: %{type: "string", description: "The file's bytes, base64-encoded."},
              content_type: %{
                type: "string",
                description:
                  "The MIME type, e.g. application/pdf. Guessed from the name if left out."
              }
            }),
          required: ["device_id", "filename", "content_base64"],
          additionalProperties: false
        },
        annotations: %{readOnlyHint: false, destructiveHint: false, openWorldHint: false}
      },
      %{
        name: "list_inbox",
        title: "List inbox",
        description:
          "Lists messages and files other devices sent to this one that haven't expired, newest first. Doesn't open them.",
        inputSchema: %{type: "object", properties: %{}, additionalProperties: false},
        annotations: %{readOnlyHint: true, openWorldHint: false}
      },
      %{
        name: "read_message",
        title: "Read message",
        description:
          "Decrypts and returns a message sent to this device. Counts as one open toward the sender's limit.",
        inputSchema: %{
          type: "object",
          properties: %{id: @item_id},
          required: ["id"],
          additionalProperties: false
        },
        annotations: %{readOnlyHint: false, destructiveHint: false, openWorldHint: false}
      },
      %{
        name: "read_file",
        title: "Read file",
        description: """
        Decrypts and returns a file sent to this device: images as images, text as \
        text, anything else as an embedded resource. Counts as one download toward \
        the sender's limit.\
        """,
        inputSchema: %{
          type: "object",
          properties: %{id: @item_id},
          required: ["id"],
          additionalProperties: false
        },
        annotations: %{readOnlyHint: false, destructiveHint: false, openWorldHint: false}
      }
    ]
  end

  @doc """
  Runs a tool. `{:error, message}` is a failure the model should see and can
  act on; `:unknown_tool` is a protocol error.
  """
  @spec call(String.t(), map(), Phemera.Accounts.Device.t()) ::
          {:ok, map()} | {:ok, map(), [map()]} | {:error, String.t()} | :unknown_tool
  def call("create_short_link", args, device) do
    with {:ok, url} <- required_string(args, "url"),
         {:ok, expires_in} <- duration(args["expires_in"]),
         {:ok, max_opens} <- optional_integer(args, "max_opens") do
      params =
        %{
          "expires_in" => expires_in,
          "max_downloads" => max_opens,
          "password" => args["password"]
        }

      case Sharing.create_short_link(device, url, params) do
        {:ok, link} ->
          {:ok, %{short_link: link_json(link)}}

        {:error, %Ecto.Changeset{} = changeset} ->
          {:error, Errors.message(changeset)}

        {:error, :code_allocation_failed} ->
          {:error, "Could not allocate a short code. Try again."}

        {:error, {:plan_limit, reason}} ->
          {:error, Phemera.Plans.limit_message(reason)}
      end
    end
  end

  def call("list_short_links", args, device) do
    with {:ok, kind} <- optional_kind(args["kind"]) do
      links =
        device
        |> Sharing.list_short_links()
        |> Enum.map(&link_json/1)
        |> Enum.filter(&(is_nil(kind) or &1.kind == kind))

      {:ok, %{short_links: links, count: length(links)}}
    end
  end

  def call("get_link_stats", args, device) do
    with {:ok, code} <- code(args),
         {:ok, days} <- range(args["days"]),
         {:ok, link} <- own_link(device, code) do
      today = Date.utc_today()
      start = Date.add(today, 1 - days)
      opened = Audience.links([device.id], start, today) |> Map.get(link.code, %{})
      breakdown = Audience.breakdown([device.id], start, today, code: link.code)

      {:ok,
       %{
         short_link: link_json(link),
         period: %{days: days, start: Date.to_iso8601(start), end: Date.to_iso8601(today)},
         human_opens: Map.get(opened, :opens, 0),
         unique_visitors: Map.get(opened, :visitors, 0),
         audience: top_values(breakdown)
       }}
    end
  end

  def call("get_dashboard", args, device) do
    with {:ok, days} <- range(args["days"]) do
      {:ok, dashboard_json(Dashboard.build(device, nil, %{"days" => Integer.to_string(days)}))}
    end
  end

  def call("delete_short_link", args, device) do
    with {:ok, code} <- code(args) do
      case Sharing.delete_short_link(device, code) do
        :ok -> {:ok, %{deleted: String.upcase(code)}}
        {:error, :not_found} -> {:error, "No link #{code} on this device."}
      end
    end
  end

  def call("list_devices", _args, device) do
    devices = DeviceSharing.devices(device)
    {:ok, %{devices: devices, count: length(devices)}}
  end

  def call("send_message", args, device) do
    with {:ok, recipient_id} <- required_string(args, "device_id"),
         {:ok, text} <- required_string(args, "text"),
         {:ok, limits} <- transfer_limits(args) do
      device
      |> DeviceSharing.send_text(recipient_id, text, limits)
      |> sent()
    end
  end

  def call("send_file", args, device) do
    with {:ok, recipient_id} <- required_string(args, "device_id"),
         {:ok, filename} <- required_string(args, "filename"),
         {:ok, encoded} <- required_string(args, "content_base64"),
         {:ok, bytes} <- base64(encoded),
         {:ok, limits} <- transfer_limits(args) do
      content_type = present(args["content_type"]) || MIME.from_path(filename)

      device
      |> DeviceSharing.send_file(
        recipient_id,
        Path.basename(filename),
        content_type,
        bytes,
        limits
      )
      |> sent()
    end
  end

  def call("list_inbox", _args, device) do
    items =
      Enum.map(DeviceSharing.inbox(device), fn {transfer, sender} ->
        %{
          id: transfer.id,
          kind: transfer.kind,
          from: sender && %{id: sender.id, name: sender.display_name},
          opens: transfer.download_count,
          max_opens: transfer.max_downloads,
          sent_at: Phemera.Time.iso8601(transfer.created_at),
          expires_at: Phemera.Time.iso8601(transfer.expires_at)
        }
      end)

    {:ok, %{items: items, count: length(items)}}
  end

  def call("read_message", args, device) do
    with {:ok, id} <- required_string(args, "id") do
      case DeviceSharing.read_text(device, id) do
        {:ok, text, transfer} ->
          {:ok, %{id: transfer.id, text: text, opens: transfer.download_count}}

        {:error, reason} ->
          {:error, device_error(reason)}
      end
    end
  end

  def call("read_file", args, device) do
    with {:ok, id} <- required_string(args, "id") do
      case DeviceSharing.read_file(device, id) do
        {:ok, file} ->
          summary = %{
            id: id,
            filename: file.filename,
            content_type: file.content_type,
            byte_size: byte_size(file.bytes)
          }

          {:ok, summary, [%{type: "text", text: Jason.encode!(summary)}, file_content(id, file)]}

        {:error, reason} ->
          {:error, device_error(reason)}
      end
    end
  end

  def call(_name, _args, _device), do: :unknown_tool

  defp sent({:ok, transfer, recipient}) do
    {:ok,
     %{
       sent: %{
         id: transfer.id,
         kind: transfer.kind,
         to: %{id: recipient.id, name: recipient.display_name},
         expires_at: Phemera.Time.iso8601(transfer.expires_at),
         max_opens: transfer.max_downloads
       }
     }}
  end

  defp sent({:error, reason}), do: {:error, device_error(reason)}

  @text_preview_bytes 256 * 1024

  defp file_content(id, %{content_type: type, bytes: bytes, filename: name}) do
    cond do
      String.starts_with?(type, "image/") ->
        %{type: "image", mimeType: type, data: Base.encode64(bytes)}

      text_like?(type) and byte_size(bytes) <= @text_preview_bytes and String.valid?(bytes) ->
        %{type: "text", text: bytes}

      true ->
        %{
          type: "resource",
          resource: %{
            uri: "phemera://inbox/#{id}/#{URI.encode(name)}",
            mimeType: present(type) || "application/octet-stream",
            blob: Base.encode64(bytes)
          }
        }
    end
  end

  defp text_like?(type),
    do:
      String.starts_with?(type, "text/") or
        type in ~w(application/json application/xml application/javascript application/x-yaml)

  defp device_error(%Ecto.Changeset{} = changeset), do: Errors.message(changeset)

  defp device_error({:plan_limit, reason}), do: Phemera.Plans.limit_message(reason)

  defp device_error(:recipient_not_found),
    do:
      "That device isn't reachable right now. Call list_devices: devices appear while they're online on the same network, or saved to the same account or team."

  defp device_error(:recipient_has_no_key),
    do: "That device hasn't set up encryption yet. Open Phemera on it, then try again."

  defp device_error(:file_too_large),
    do: "Files must be #{div(DeviceSharing.max_file_bytes(), 1024 * 1024)} MiB or smaller."

  defp device_error(:blocked),
    do: "This file matched a known-harmful content list and was blocked."

  defp device_error(:key_held_by_browser),
    do:
      "This server is connected with a browser device's token. That device's key never leaves the browser, so the server can't open what it receives. Connect with a token for a dedicated assistant device (see docs/mcp.md)."

  defp device_error(:key_unreadable),
    do:
      "This device's stored key can't be read (the server's secret changed), so it can't open anything sent to it. Connect with a new assistant device."

  defp device_error(:undecryptable),
    do: "This item couldn't be decrypted. It may have been sent before this device's key existed."

  defp device_error(:not_found),
    do: "No such item in this device's inbox. It may have expired or reached its limit."

  defp device_error(_reason), do: "Something went wrong storing the file. Try again."

  defp transfer_limits(args) do
    with {:ok, seconds} <- transfer_duration(args["expires_in"]),
         {:ok, max_opens} <- optional_integer(args, "max_opens") do
      {:ok, %{"expires_in" => seconds, "max_downloads" => max_opens}}
    end
  end

  defp transfer_duration(nil), do: {:ok, Phemera.Sharing.Expiration.default_seconds()}

  defp transfer_duration(value) do
    case Map.fetch(@transfer_durations, value) do
      {:ok, seconds} ->
        {:ok, seconds}

      :error ->
        {:error,
         "expires_in must be one of #{@transfer_durations |> Map.keys() |> Enum.sort() |> Enum.join(", ")}."}
    end
  end

  defp base64(encoded) do
    case Base.decode64(encoded, ignore: :whitespace) do
      {:ok, bytes} -> {:ok, bytes}
      :error -> {:error, "content_base64 isn't valid base64."}
    end
  end

  defp present(value) when value in [nil, ""], do: nil
  defp present(value), do: value

  defp dashboard_json(data) do
    current = Enum.filter(data.audience.daily, &(&1.day >= data.start))

    %{
      period: %{days: data.days, start: data.start, end: data.end},
      totals: Map.take(data.totals, [:views, :downloads, :created]),
      previous_period: Map.take(data.previous, [:views, :downloads, :created]),
      by_kind: data.totals.by_kind,
      audience:
        %{
          human_opens: sum(current, :opens),
          bot_opens: sum(current, :bots),
          unique_visitors: sum(current, :visitors),
          busiest_hours_utc: busiest_hours(data.audience.breakdown)
        }
        |> Map.merge(top_values(data.audience.breakdown)),
      top_links:
        data.audience.links
        |> Enum.take(10)
        |> Enum.map(fn row ->
          row
          |> Map.take([:code, :kind, :opens, :visitors, :previous_opens])
          |> Map.put(:short_url, row.code |> Sharing.get_live_short_link() |> short_url(row.code))
        end),
      live_links: length(data.links)
    }
  end

  defp sum(rows, key), do: rows |> Enum.map(&Map.fetch!(&1, key)) |> Enum.sum()

  defp top_values(breakdown) do
    for dimension <- ~w(source country device os campaign), into: %{} do
      values =
        breakdown
        |> Enum.filter(&(&1.dimension == dimension))
        |> Enum.group_by(& &1.value, & &1.count)
        |> Enum.map(fn {value, counts} -> %{value: value, opens: Enum.sum(counts)} end)
        |> Enum.sort_by(&{-&1.opens, &1.value})
        |> Enum.take(@top)

      {:"top_#{plural(dimension)}", values}
    end
  end

  defp plural("os"), do: "operating_systems"
  defp plural("country"), do: "countries"
  defp plural(dimension), do: dimension <> "s"

  defp busiest_hours(breakdown) do
    breakdown
    |> Enum.filter(&(&1.dimension == "hour"))
    |> Enum.group_by(& &1.value, & &1.count)
    |> Enum.map(fn {value, counts} -> {value, Enum.sum(counts)} end)
    |> Enum.sort_by(fn {value, opens} -> {-opens, value} end)
    |> Enum.take(3)
    |> Enum.map(fn {value, opens} ->
      [weekday, hour] = String.split(value, "-")
      %{when: "#{Enum.at(@weekdays, String.to_integer(weekday) - 1)} #{hour}:00", opens: opens}
    end)
  end

  defp link_json(%ShortLink{} = link) do
    kind = Phemera.Usage.link_kind(link)

    %{
      code: link.code,
      kind: kind,
      short_url: short_url(link, link.code),
      views: link.view_count || 0,
      downloads: link.download_count || 0,
      max_opens: link.max_downloads,
      password_protected: is_binary(link.password_verifier),
      expires_at: Phemera.Time.iso8601(link.expires_at),
      created_at: Phemera.Time.iso8601(link.created_at)
    }
    |> put_destination(kind, link)
  end

  defp put_destination(json, "url", link), do: Map.put(json, :destination, link.target_url)
  defp put_destination(json, _kind, _link), do: Map.put(json, :encrypted, true)

  defp short_url(%ShortLink{} = link, _code), do: Phemera.CustomDomains.page_url(link)
  defp short_url(nil, code), do: "#{Auth.origin()}/s/#{code}"

  defp own_link(device, code) do
    case Sharing.get_live_short_link(code) do
      %ShortLink{device_id: id} = link when id == device.id -> {:ok, link}
      _missing -> {:error, "No live link #{code} on this device."}
    end
  end

  defp code(args) do
    case args["code"] do
      code when is_binary(code) ->
        if code =~ ~r/^[A-Za-z0-9]{7}$/,
          do: {:ok, String.upcase(code)},
          else: {:error, "code must be the 7-character short link code."}

      _missing ->
        {:error, "code is required."}
    end
  end

  defp required_string(args, key) do
    case args[key] do
      value when is_binary(value) and value != "" -> {:ok, value}
      _missing -> {:error, "#{key} is required."}
    end
  end

  defp duration(nil), do: {:ok, Phemera.Sharing.Expiration.default_seconds()}

  defp duration(value) do
    case Map.fetch(@durations, value) do
      {:ok, seconds} -> {:ok, seconds}
      :error -> {:error, "expires_in must be one of #{Enum.join(Map.keys(@durations), ", ")}."}
    end
  end

  defp optional_integer(args, key) do
    case args[key] do
      nil -> {:ok, nil}
      value when is_integer(value) -> {:ok, value}
      _other -> {:error, "#{key} must be a whole number."}
    end
  end

  defp optional_kind(nil), do: {:ok, nil}
  defp optional_kind(kind) when kind in @kinds, do: {:ok, kind}
  defp optional_kind(_kind), do: {:error, "kind must be one of #{Enum.join(@kinds, ", ")}."}

  defp range(nil), do: {:ok, 30}
  defp range(days) when days in @ranges, do: {:ok, days}
  defp range(_days), do: {:error, "days must be one of #{Enum.join(@ranges, ", ")}."}
end
