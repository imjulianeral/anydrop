defmodule Phemera.RetentionTest do
  use Phemera.DataCase, async: true

  alias Phemera.Accounts
  alias Phemera.Accounts.Device
  alias Phemera.Auth.User
  alias Phemera.Moderation.Event
  alias Phemera.Retention
  alias Phemera.Sharing
  alias Phemera.Sharing.ShortLink
  alias Phemera.Sharing.Transfer

  @day 86_400

  test "an ended item loses its encrypted content at once and its record after 30 days" do
    device = device()
    recent = transfer(device, status: "expired", expires_at: days_ago(2), body: "ciphertext")
    old = transfer(device, status: "expired", expires_at: days_ago(31), body: "ciphertext")
    live = transfer(device, status: "delivered", expires_at: days_ago(-1), body: "ciphertext")
    {:ok, link} = Sharing.mint_short_link(device, old)

    Repo.update_all(from(l in ShortLink, where: l.code == ^link.code),
      set: [expires_at: days_ago(-30)]
    )

    Retention.run()

    assert %Transfer{body: nil, secret: nil} = Repo.get(Transfer, recent.id)
    refute Repo.get(Transfer, old.id)
    refute Repo.get_by(ShortLink, code: link.code)
    assert %Transfer{body: "ciphertext"} = Repo.get(Transfer, live.id)
  end

  test "devices without an account go after 90 days unseen, unless they still have a live link" do
    stale = device() |> seen(days_ago(91))
    sent = transfer(stale, status: "expired", expires_at: days_ago(80))
    recent = device() |> seen(days_ago(10))
    saved = device() |> seen(days_ago(200)) |> save()
    linked = device() |> seen(days_ago(200))

    {:ok, _permanent} =
      Sharing.create_short_link(linked, "https://example.com", %{"expires_in" => "never"})

    Retention.run()

    refute Repo.get(Device, stale.id)
    refute Repo.get(Transfer, sent.id)
    assert Repo.get(Device, recent.id)
    assert Repo.get(Device, saved.id)
    assert Repo.get(Device, linked.id)
  end

  test "moderation matches are kept for a year" do
    device = device()
    old = event(device, days_ago(366))
    recent = event(device, days_ago(300))

    Retention.run()

    refute Repo.get(Event, old.id)
    assert Repo.get(Event, recent.id)
  end

  defp device do
    {:ok, _token, device} = Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "retention")
    device
  end

  defp seen(device, at),
    do: device |> Ecto.Changeset.change(last_seen_at: at, created_at: at) |> Repo.update!()

  defp save(device) do
    user = Repo.insert!(%User{name: "Owner"})
    device |> Ecto.Changeset.change(user_id: user.id) |> Repo.update!()
  end

  defp transfer(device, attrs) do
    Repo.insert!(
      struct(
        Transfer,
        Keyword.merge(
          [
            id: Ecto.UUID.generate(),
            sender_id: device.id,
            kind: "text",
            body: "ciphertext",
            secret: %{"version" => 1},
            created_at: days_ago(100)
          ],
          attrs
        )
      )
    )
  end

  defp event(device, at) do
    Repo.insert!(%Event{
      action: "blocked",
      device_id: device.id,
      signal_type: "sha256",
      category: "malware",
      source: "test",
      created_at: NaiveDateTime.truncate(at, :second)
    })
  end

  defp days_ago(days),
    do: %{NaiveDateTime.add(Phemera.Time.now(), -days * @day) | microsecond: {0, 6}}
end
