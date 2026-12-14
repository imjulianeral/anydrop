import { spawn, spawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { pollUntil } from "./poll.ts";
import {
  backendPort,
  backendUrl,
  backofficePort,
  backofficeUrl,
  databaseUrl,
  testPassword,
  webPort,
  webUrl,
} from "./stack.config.ts";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const backendDir = `${root}apps/backend`;
const webDir = `${root}apps/web`;
const backofficeDir = `${root}apps/backoffice`;
const buildDir = `${root}apps/e2e/.stack`;

const BACKEND_READY_TIMEOUT_MS = 300_000;

const backendEnv = {
  ...process.env,
  ALLOWED_ORIGINS: `${webUrl},${backofficeUrl}`,
  AUTH_ORIGIN: webUrl,
  BACKOFFICE_ORIGIN: backofficeUrl,
  DATABASE_URL: databaseUrl,
  E2E_PASSWORD: testPassword,
  MIX_ENV: "dev",
  PORT: String(backendPort),
};

const viteEnv = {
  ...process.env,
  VITE_API_URL: backendUrl,
  VITE_WEBSITE_ORIGIN: webUrl,
};

const children: ChildProcess[] = [];

const stopAll = (code: number): never => {
  for (const child of children) {
    child.kill("SIGTERM");
  }
  process.exit(code);
};

const runAsync = async (
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv }
): Promise<void> => {
  const child = spawn(command, args, { ...options, stdio: "inherit" });
  children.push(child);
  const [code] = await once(child, "exit");
  if (code !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited with ${code}`);
  }
};

const start = (
  name: string,
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv }
): void => {
  const child = spawn(command, args, { ...options, stdio: "inherit" });
  child.on("exit", (code, signal) => {
    process.stderr.write(`[stack] ${name} exited (${code ?? signal})\n`);
    stopAll(code ?? 1);
  });
  children.push(child);
};

const backendIsUp = async (): Promise<true | undefined> => {
  try {
    const response = await fetch(`${backendUrl}/up`);
    return response.ok ? true : undefined;
  } catch {
    return undefined;
  }
};

const SHARED_BUILD_INPUTS = [
  "nub.lock",
  "package.json",
  "tsconfig.json",
  "infra/ports.ts",
].map((file) => `${root}${file}`);

const appSourceFiles = (dir: string): string[] => {
  const listed = spawnSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."],
    { cwd: dir, encoding: "utf-8" }
  );
  if (listed.status !== 0) {
    throw new Error(`git ls-files failed in ${dir}: ${listed.stderr}`);
  }
  const tracked = listed.stdout.split("\0").filter((file) => file !== "");
  const envFiles = readdirSync(dir).filter((file) => file.startsWith(".env"));
  return [...tracked, ...envFiles].map((file) => `${dir}/${file}`);
};

const buildFingerprint = (dir: string): string => {
  const hash = createHash("sha256");
  const viteVars = Object.entries(viteEnv)
    .filter(([key]) => key.startsWith("VITE_"))
    .toSorted(([a], [b]) => a.localeCompare(b));
  hash.update(JSON.stringify(viteVars));
  const files = [...SHARED_BUILD_INPUTS, ...appSourceFiles(dir)].toSorted();
  for (const file of files) {
    if (existsSync(file)) {
      hash.update(file).update("\0").update(readFileSync(file)).update("\0");
    }
  }
  return hash.digest("hex");
};

const buildApp = async ({
  dir,
  name,
}: {
  dir: string;
  name: string;
}): Promise<void> => {
  const outDir = `${buildDir}/${name}`;
  const stampFile = `${buildDir}/${name}.inputs`;
  const fingerprint = buildFingerprint(dir);
  const upToDate =
    existsSync(`${outDir}/index.html`) &&
    existsSync(stampFile) &&
    readFileSync(stampFile, "utf-8") === fingerprint;
  if (upToDate) {
    process.stderr.write(`[stack] ${name} build is up to date\n`);
    return;
  }
  await runAsync(
    "nubx",
    ["vite", "build", "--outDir", outDir, "--emptyOutDir"],
    {
      cwd: dir,
      env: viteEnv,
    }
  );
  writeFileSync(stampFile, fingerprint);
};

const apps = [
  { dir: webDir, name: "web", port: webPort },
  { dir: backofficeDir, name: "backoffice", port: backofficePort },
];

const startStack = async (): Promise<void> => {
  const builds = Promise.allSettled(apps.map(buildApp));

  await runAsync(
    "mix",
    [
      "do",
      "ecto.drop",
      "--force-drop",
      "--quiet",
      "+",
      "ecto.create",
      "--quiet",
      "+",
      "ecto.migrate",
      "--quiet",
      "+",
      "run",
      "../e2e/support/seed.exs",
    ],
    { cwd: backendDir, env: backendEnv }
  );
  start("phoenix", "mix", ["phx.server"], {
    cwd: backendDir,
    env: backendEnv,
  });
  await pollUntil(backendIsUp, {
    message: `Phoenix did not answer ${backendUrl}/up in time`,
    timeout: BACKEND_READY_TIMEOUT_MS,
  });

  const buildResults = await builds;
  const failedBuild = buildResults.find(
    (result) => result.status === "rejected"
  );
  if (failedBuild) {
    throw failedBuild.reason;
  }

  for (const { dir, name, port } of apps) {
    start(
      name,
      "nubx",
      [
        "vite",
        "preview",
        "--outDir",
        `${buildDir}/${name}`,
        "--port",
        String(port),
        "--strictPort",
      ],
      { cwd: dir, env: viteEnv }
    );
  }
};

process.on("SIGTERM", () => stopAll(0));
process.on("SIGINT", () => stopAll(0));

try {
  await startStack();
} catch (error) {
  process.stderr.write(`[stack] ${String(error)}\n`);
  stopAll(1);
}
