# Accounts the e2e suite signs in with. Run from apps/backend against an empty
# database: `mix run ../e2e/support/seed.exs`. Each one has a confirmed email
# sign-in with E2E_PASSWORD, so no test spends the sign-up throttle on them.

alias Phemera.Auth.Identity
alias Phemera.Auth.User
alias Phemera.Repo

password = System.fetch_env!("E2E_PASSWORD")

accounts = [
  %{email: "free@e2e.test", name: "Free Tester", plan: "free", operator: false},
  %{email: "team@e2e.test", name: "Team Tester", plan: "team", operator: false},
  %{email: "operator@e2e.test", name: "Operator Tester", plan: "free", operator: true}
]

for account <- accounts do
  user = Repo.insert!(struct(User, account))

  %Identity{user_id: user.id}
  |> Identity.email_changeset(%{email: account.email})
  |> Identity.password_changeset(%{password: password})
  |> Identity.confirm_changeset()
  |> Repo.insert!()
end
