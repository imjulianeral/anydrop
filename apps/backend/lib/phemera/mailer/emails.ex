defmodule Phemera.Mailer.Emails do
  @moduledoc false
  import Swoosh.Email

  alias Phemera.Mailer

  def team_invitation(invitation, team, inviter, url) do
    inviter_name = inviter.name || "Someone"

    new()
    |> to(invitation.email)
    |> from(Mailer.from())
    |> subject("#{inviter_name} invited you to #{team.name} on Phemera")
    |> text_body("""
    #{inviter_name} invited you to join #{team.name} on Phemera.

    Members of a team can send files to each other's saved devices from anywhere.

    Accept the invitation and create your account:
    #{url}

    This link works once and expires in 7 days. If you weren't expecting it, you can ignore this email.
    """)
    |> html_body("""
    <!doctype html>
    <html>
      <body style="margin:0;padding:24px;background:#f5f5f4;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1c1917">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr><td align="center">
            <table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px" cellspacing="0" cellpadding="0">
              <tr><td>
                <p style="margin:0 0 8px;font-size:14px;color:#78716c">Phemera</p>
                <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">#{escape(inviter_name)} invited you to #{escape(team.name)}</h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.5">Members of a team can send files to each other's saved devices from anywhere.</p>
                <a href="#{escape(url)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:999px;font-size:15px;font-weight:600">Accept invitation</a>
                <p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#78716c">This link works once and expires in 7 days. If you weren't expecting it, you can ignore this email.</p>
              </td></tr>
            </table>
          </td></tr>
        </table>
      </body>
    </html>
    """)
  end

  def confirm_email(address, url) do
    action_email(address, %{
      subject: "Confirm your email for Phemera",
      heading: "Confirm your email",
      body: "Confirm that #{address} is yours to finish setting up email sign-in on Phemera.",
      button: "Confirm email",
      url: url,
      footer:
        "This link works once and expires in 24 hours. If you didn't ask for it, you can ignore this email and nothing will change."
    })
  end

  def reset_password(address, url) do
    action_email(address, %{
      subject: "Reset your Phemera password",
      heading: "Reset your password",
      body:
        "Choose a new password for the Phemera account that signs in with #{address}. Doing so signs the account out everywhere else.",
      button: "Choose a new password",
      url: url,
      footer:
        "This link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email and your password stays the same."
    })
  end

  def account_exists(address, url) do
    action_email(address, %{
      subject: "You already have a Phemera account",
      heading: "You already have an account",
      body:
        "Someone, probably you, tried to set up email sign-in with #{address}, which already signs in to a Phemera account. Sign in instead, or choose \"Forgot password?\" to reset it.",
      button: "Open Phemera",
      url: url,
      footer: "If this wasn't you, you can ignore this email. Nothing has changed."
    })
  end

  def test_message(address) do
    new()
    |> to(address)
    |> from(Mailer.from())
    |> subject("Phemera mail check")
    |> text_body("If you can read this, Phemera can deliver email to #{address}.")
  end

  defp action_email(address, content) do
    new()
    |> to(address)
    |> from(Mailer.from())
    |> subject(content.subject)
    |> text_body("""
    #{content.body}

    #{content.button}:
    #{content.url}

    #{content.footer}
    """)
    |> html_body("""
    <!doctype html>
    <html>
      <body style="margin:0;padding:24px;background:#f5f5f4;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#1c1917">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr><td align="center">
            <table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:16px;padding:32px" cellspacing="0" cellpadding="0">
              <tr><td>
                <p style="margin:0 0 8px;font-size:14px;color:#78716c">Phemera</p>
                <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">#{escape(content.heading)}</h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.5">#{escape(content.body)}</p>
                <a href="#{escape(content.url)}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:999px;font-size:15px;font-weight:600">#{escape(content.button)}</a>
                <p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#78716c">#{escape(content.footer)}</p>
              </td></tr>
            </table>
          </td></tr>
        </table>
      </body>
    </html>
    """)
  end

  defp escape(value), do: value |> Plug.HTML.html_escape() |> IO.iodata_to_binary()
end
