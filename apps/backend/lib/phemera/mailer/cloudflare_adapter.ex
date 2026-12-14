defmodule Phemera.Mailer.CloudflareAdapter do
  @moduledoc """
  Sends through Cloudflare Email Sending. The backend can't hold a Workers
  `send_email` binding itself, so it posts each message to the Api Worker's
  `/internal/mail` route, which sends it with the binding. The route only
  accepts the shared mail secret, and the Worker fixes the sender address.

  Config: `:endpoint` (the route's URL) and `:secret`.
  """
  use Swoosh.Adapter, required_config: [:endpoint, :secret]

  alias Swoosh.Email

  @impl true
  def deliver(%Email{} = email, config) do
    endpoint = config[:endpoint]
    body = email |> payload() |> Jason.encode!()

    request =
      {String.to_charlist(endpoint),
       [{~c"authorization", String.to_charlist("Bearer " <> config[:secret])}],
       ~c"application/json", body}

    options = [connect_timeout: 5_000, timeout: 15_000] ++ tls_options(endpoint)

    case :httpc.request(:post, request, options, body_format: :binary) do
      {:ok, {{_version, status, _reason}, _headers, _body}} when status in 200..299 ->
        {:ok, %{}}

      {:ok, {{_version, status, _reason}, _headers, response}} ->
        {:error, {:status, status, response}}

      {:error, reason} ->
        {:error, reason}
    end
  end

  @doc false
  def payload(%Email{} = email) do
    %{
      to: Enum.map(email.to, &address/1),
      subject: email.subject,
      text: email.text_body,
      html: email.html_body,
      reply_to: email.reply_to && address(email.reply_to)
    }
    |> Map.reject(fn {_key, value} -> is_nil(value) end)
  end

  defp address({_name, address}), do: address
  defp address(address) when is_binary(address), do: address

  defp tls_options("https://" <> _rest) do
    [
      ssl: [
        verify: :verify_peer,
        cacerts: :public_key.cacerts_get(),
        customize_hostname_check: [
          match_fun: :public_key.pkix_verify_hostname_match_fun(:https)
        ]
      ]
    ]
  end

  defp tls_options(_endpoint), do: []
end
