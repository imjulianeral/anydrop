export const webPort = 3100;
export const backofficePort = 3102;
export const backendPort = 4100;

export const webUrl = `http://localhost:${webPort}`;
export const backofficeUrl = `http://localhost:${backofficePort}`;
export const backendUrl = `http://localhost:${backendPort}`;

export const databaseUrl =
  process.env.E2E_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:51214/phemera_e2e";

export const testPassword =
  process.env.E2E_PASSWORD ?? "e2e-correct-horse-battery";

export const accounts = {
  free: { email: "free@e2e.test", name: "Free Tester" },
  operator: { email: "operator@e2e.test", name: "Operator Tester" },
  team: { email: "team@e2e.test", name: "Team Tester" },
} as const;

export type AccountName = keyof typeof accounts;

export const sessionAccounts = [
  "free",
  "team",
] as const satisfies AccountName[];
