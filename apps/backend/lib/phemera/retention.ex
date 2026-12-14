defmodule Phemera.Retention do
  @moduledoc """
  How long records last after they stop being useful. The privacy notice
  (apps/web/src/components/docs/privacy-*.tsx) states these periods; change
  both together.

  - An item's encrypted content and wrapped key are cleared as soon as it
    expires, fails or is blocked. The file itself is deleted from storage by
    `Phemera.Sharing.expire_stale/0`.
  - The remaining record (size, kind, devices, times) is deleted
    #{30} days after the item ended, so abuse reports can still be checked.
  - A device without an account that hasn't been seen for #{90} days is
    deleted with its records, unless it still has a live link.
  - Content-moderation matches are kept for #{365} days.
  - Invitations that were accepted, revoked or expired go after #{90} days.
  - An email sign-in whose address was never confirmed is deleted after
    #{7} days, with its account if it had no other way to sign in.

  Runs with the expire job (`PhemeraWeb.Internal.ExpireController`).
  """
  import Ecto.Query

  alias Phemera.Accounts.Device
  alias Phemera.Auth.Identity
  alias Phemera.Auth.Passkey
  alias Phemera.Auth.Throttle
  alias Phemera.Auth.User
  alias Phemera.Moderation.Event
  alias Phemera.Repo
  alias Phemera.Sharing.ShortLink
  alias Phemera.Sharing.Transfer
  alias Phemera.Teams.Invitation
  alias Phemera.Time

  @ended_record_days 30
  @inactive_device_days 90
  @moderation_days 365
  @closed_invitation_days 90
  @unconfirmed_email_days 7
  @ended ~w(expired failed blocked)

  @spec run() :: :ok
  def run do
    clear_ended_content()
    delete_ended_transfers()
    delete_inactive_devices()
    prune_moderation_events()
    prune_invitations()
    delete_unconfirmed_emails()
    Throttle.prune()
    :ok
  end

  @doc "Clears the encrypted body and wrapped key of items that have ended."
  @spec clear_ended_content() :: non_neg_integer()
  def clear_ended_content do
    {count, _rows} =
      from(transfer in Transfer,
        where: transfer.status in @ended,
        where: not is_nil(transfer.body) or not is_nil(transfer.secret)
      )
      |> Repo.update_all(set: [body: nil, secret: nil])

    count
  end

  @doc "Deletes the records of items that ended more than #{@ended_record_days} days ago."
  @spec delete_ended_transfers() :: non_neg_integer()
  def delete_ended_transfers do
    cutoff = NaiveDateTime.add(Time.now(), -@ended_record_days * 86_400)

    ids =
      from(transfer in Transfer,
        where: transfer.status in @ended and transfer.expires_at < ^cutoff,
        select: transfer.id
      )

    delete_transfers(ids)
  end

  @doc """
  Deletes devices without an account that haven't been seen for
  #{@inactive_device_days} days, with everything they sent or received.
  Devices that still own a live link are kept, so permanent links keep
  working.
  """
  @spec delete_inactive_devices() :: non_neg_integer()
  def delete_inactive_devices do
    now = Time.now()
    cutoff = NaiveDateTime.add(now, -@inactive_device_days * 86_400)

    live_link_owners =
      from(link in ShortLink,
        where: not is_nil(link.device_id),
        where: is_nil(link.expires_at) or link.expires_at > ^now,
        select: link.device_id
      )

    ids =
      from(device in Device,
        where: is_nil(device.user_id),
        where: coalesce(device.last_seen_at, device.created_at) < ^cutoff,
        where: device.id not in subquery(live_link_owners),
        select: device.id
      )
      |> Repo.all()

    if ids == [] do
      0
    else
      Repo.transaction(fn ->
        from(link in ShortLink, where: link.device_id in ^ids) |> Repo.delete_all()

        delete_transfers(
          from(transfer in Transfer,
            where: transfer.sender_id in ^ids or transfer.recipient_id in ^ids,
            select: transfer.id
          )
        )

        {count, _rows} = from(device in Device, where: device.id in ^ids) |> Repo.delete_all()
        count
      end)
      |> elem(1)
    end
  end

  @spec prune_moderation_events() :: non_neg_integer()
  def prune_moderation_events do
    cutoff = NaiveDateTime.add(Time.now(), -@moderation_days * 86_400)
    {count, _rows} = from(event in Event, where: event.created_at < ^cutoff) |> Repo.delete_all()
    count
  end

  @spec prune_invitations() :: non_neg_integer()
  def prune_invitations do
    now = DateTime.utc_now()
    cutoff = DateTime.add(now, -@closed_invitation_days * 86_400)

    {count, _rows} =
      from(invitation in Invitation,
        where: invitation.status != "pending" or invitation.expires_at < ^now,
        where: invitation.updated_at < ^cutoff
      )
      |> Repo.delete_all()

    count
  end

  @doc """
  Deletes email sign-ins that were never confirmed within
  #{@unconfirmed_email_days} days. An account that was only ever such a
  sign-up goes with it: nobody could have signed in to it.
  """
  @spec delete_unconfirmed_emails() :: non_neg_integer()
  def delete_unconfirmed_emails do
    cutoff = DateTime.add(DateTime.utc_now(), -@unconfirmed_email_days * 86_400)

    stale =
      from(identity in Identity,
        where: identity.provider == "email" and is_nil(identity.confirmed_at),
        where: identity.inserted_at < ^cutoff
      )

    user_ids = Repo.all(from identity in stale, select: identity.user_id)
    {count, _rows} = Repo.delete_all(stale)

    from(user in User,
      where: user.id in ^user_ids,
      where: user.id not in subquery(from passkey in Passkey, select: passkey.user_id),
      where: user.id not in subquery(from identity in Identity, select: identity.user_id)
    )
    |> Repo.delete_all()

    count
  end

  defp delete_transfers(ids_query) do
    from(link in ShortLink, where: link.transfer_id in subquery(ids_query))
    |> Repo.delete_all()

    {count, _rows} =
      from(transfer in Transfer, where: transfer.id in subquery(ids_query))
      |> Repo.delete_all()

    count
  end
end
