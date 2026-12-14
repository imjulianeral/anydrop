defmodule Phemera.PlansTest do
  use Phemera.DataCase, async: true

  alias Phemera.Accounts
  alias Phemera.Auth.User
  alias Phemera.PlanFixture
  alias Phemera.Plans
  alias Phemera.Sharing
  alias Phemera.Sharing.Transfer
  alias Phemera.Teams
  alias Phemera.Teams.Member

  @gb 1_000_000_000

  test "the pricing page's catalog matches the plans sold here" do
    published =
      "../web/src/lib/plan-catalog.json"
      |> Path.expand(File.cwd!())
      |> File.read!()
      |> Jason.decode!()

    assert published == Plans.catalog() |> Jason.encode!() |> Jason.decode!()
  end

  test "the free plan caps file size and how long transfers last" do
    device = device()

    assert {:ok, _transfer, nil} = send_file(device, 2 * @gb)

    assert {:error, {:plan_limit, {:file_too_large, max, "free"}} = error} =
             send_file(device, 2 * @gb + 1)

    assert max == 2 * @gb
    assert message(error) == "The free plan sends files up to 2 GB. Pro allows 10 GB."

    assert {:error, {:plan_limit, {:expiry_too_long, 86_400, "free"}}} =
             send_file(device, 1_000, %{"expires_in" => 604_800})

    assert {:ok, _transfer, nil} = send_file(device, 1_000, %{"expires_in" => 86_400})
  end

  test "free uploads from one network stop at the daily cap" do
    device = device()

    for _n <- 1..5, do: assert({:ok, _transfer, nil} = send_file(device, 2 * @gb, %{}, "1.2.3.4"))

    assert {:error, {:plan_limit, {:daily_limit, _cap, "free"}}} =
             send_file(device, 1_000, %{}, "1.2.3.4")

    assert {:ok, _transfer, nil} = send_file(device, 2 * @gb, %{}, "5.6.7.8")
    assert {:ok, _transfer, nil} = send_file(device, 2 * @gb)
  end

  test "paid storage fills with live files and frees as they expire" do
    device = PlanFixture.on_plan(device(), "pro")

    for _n <- 1..10, do: assert({:ok, _transfer, nil} = send_file(device, 10 * @gb))

    assert {:error, {:plan_limit, {:storage_full, quota, "pro"}} = error} =
             send_file(device, 1_000)

    assert quota == 100 * @gb
    assert message(error) =~ "Your 100 GB of Pro storage is full."
    assert message(error) =~ "Team allows 1 TB of storage."

    Repo.update_all(Transfer, set: [expires_at: ~N[2000-01-01 00:00:00]])
    assert {:ok, _transfer, nil} = send_file(device, 10 * @gb)

    assert {:ok, _transfer, nil} = send_file(device, 1_000, %{"expires_in" => 604_800})
  end

  test "team members work under the owner's plan and share its storage" do
    owner = Repo.insert!(%User{name: "Owner", plan: "team"})
    {:ok, team} = Teams.create(owner, "Crew")
    member = Repo.insert!(%User{name: "Member"})
    Repo.insert!(%Member{team_id: team.id, user_id: member.id, role: "member"})

    owner_device = save(device(), owner)
    member_device = save(device(), member)

    assert %{plan: "team"} = Plans.for_device(member_device)
    assert {:ok, _transfer, nil} = send_file(member_device, 100 * @gb)

    assert {:error, {:plan_limit, {:file_too_large, _max, "team"}}} =
             send_file(member_device, 100 * @gb + 1)

    for _n <- 1..9, do: assert({:ok, _transfer, nil} = send_file(owner_device, 100 * @gb))
    assert Plans.storage_used(Plans.scope(member)) == 1_000 * @gb

    assert {:error, {:plan_limit, {:storage_full, _quota, "team"}}} =
             send_file(member_device, 1_000)
  end

  test "the summary reports the plan, its limits and what's used" do
    user = Repo.insert!(%User{name: "Pro", plan: "pro"})
    send_file(save(device(), user), 3 * @gb)

    assert %{
             plan: "pro",
             inherited: false,
             limits: %{storage_bytes: 100_000_000_000, max_file_bytes: 10_000_000_000},
             usage: %{storage_bytes: 3_000_000_000}
           } = Plans.summary(user)
  end

  defp device do
    {:ok, _token, device} = Accounts.create_session(%{"id" => Ecto.UUID.generate()}, "plans-test")
    device
  end

  defp save(device, user), do: device |> Ecto.Changeset.change(user_id: user.id) |> Repo.update!()

  defp send_file(device, bytes, params \\ %{}, ip \\ nil) do
    Sharing.create_transfer(
      device,
      Map.merge(
        %{
          "kind" => "file",
          "filename" => "secret.anyshare",
          "content_type" => "application/octet-stream",
          "byte_size" => bytes,
          "secret" => %{
            "version" => 3,
            "kdf" => "hkdf-sha256",
            "password" => false,
            "cipher" => "secretstream-xchacha20poly1305"
          }
        },
        params
      ),
      ip: ip
    )
  end

  defp message({:plan_limit, reason}), do: Plans.limit_message(reason)
end
