import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Counts = Record<string, number>;
type Locations = Record<string, number[]>;

interface OxlintReport {
  diagnostics: {
    code: string;
    filename: string;
    labels?: { span: { line: number; offset: number } }[];
  }[];
}

const BASELINE_PATH = fileURLToPath(new URL("baseline.json", import.meta.url));
const ELIXIR_COUNTER = fileURLToPath(
  new URL("elixir-comments.exs", import.meta.url)
);
const ELIXIR_ROOT = "apps/backend";
const NO_COMMENTS_RULE = "landmines-style(no-comments)";
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

const run = (command: string, args: string[], env: NodeJS.ProcessEnv = {}) => {
  const result = spawnSync(command, args, {
    encoding: "utf-8",
    env: { ...process.env, ...env },
    maxBuffer: MAX_OUTPUT_BYTES,
  });
  if (result.error) {
    throw result.error;
  }
  if (!result.stdout.trim()) {
    throw new Error(`${command} produced no report:\n${result.stderr}`);
  }
  return result.stdout;
};

const locateTypeScript = (): Locations => {
  const report = JSON.parse(
    run("oxlint", ["--format", "json"], { COMMENT_RATCHET: "1" })
  ) as OxlintReport;
  const seen = new Set<string>();
  const locations: Locations = {};
  for (const { code, filename, labels } of report.diagnostics) {
    const span = labels?.[0]?.span;
    const key = `${filename}@${span?.offset}`;
    if (code === NO_COMMENTS_RULE && span && !seen.has(key)) {
      seen.add(key);
      (locations[filename] ??= []).push(span.line);
    }
  }
  return locations;
};

const locateElixir = (): Locations =>
  JSON.parse(run("elixir", [ELIXIR_COUNTER, ELIXIR_ROOT])) as Locations;

const countsOf = (locations: Locations): Counts =>
  Object.fromEntries(
    Object.entries(locations).map(([file, lines]) => [file, lines.length])
  );

const readBaseline = (): Counts =>
  JSON.parse(readFileSync(BASELINE_PATH, "utf-8")) as Counts;

const sorted = (counts: Counts): Counts =>
  Object.fromEntries(
    Object.entries(counts).toSorted(([a], [b]) => a.localeCompare(b))
  );

const compare = (baseline: Counts, current: Counts) => {
  const grown: string[] = [];
  const shrunk: string[] = [];
  for (const [file, count] of Object.entries(current)) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) {
      grown.push(`  ${file}: ${allowed} → ${count}`);
    }
  }
  for (const [file, allowed] of Object.entries(baseline)) {
    const count = current[file] ?? 0;
    if (count < allowed) {
      shrunk.push(`  ${file}: ${allowed} → ${count}`);
    }
  }
  return { grown, shrunk };
};

const total = (counts: Counts) =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

const main = () => {
  const update = process.argv.includes("--update");
  const locations = { ...locateTypeScript(), ...locateElixir() };
  if (process.argv.includes("--list")) {
    for (const [file, lines] of Object.entries(locations)) {
      for (const line of lines.toSorted((a, b) => a - b)) {
        process.stdout.write(`${file}:${line}\n`);
      }
    }
    return;
  }
  const current = countsOf(locations);
  if (process.argv.includes("--init")) {
    writeFileSync(
      BASELINE_PATH,
      `${JSON.stringify(sorted(current), null, 2)}\n`
    );
    process.stdout.write(
      `Baseline written: ${total(current)} comments in ${Object.keys(current).length} files.\n`
    );
    return;
  }
  const baseline = readBaseline();
  const { grown, shrunk } = compare(baseline, current);

  if (grown.length > 0) {
    process.stderr.write(
      `Comments added (docs/adr/0001-no-code-comments.md). Move decisions into an ADR, file excuses under docs/issues, delete the rest:\n${grown.join("\n")}\n`
    );
    process.exitCode = 1;
    return;
  }

  if (update) {
    const tightened = Object.fromEntries(
      Object.entries(baseline)
        .map(([file, allowed]) => [file, Math.min(allowed, current[file] ?? 0)])
        .filter(([, count]) => Number(count) > 0)
    ) as Counts;
    writeFileSync(
      BASELINE_PATH,
      `${JSON.stringify(sorted(tightened), null, 2)}\n`
    );
    process.stdout.write(
      `Baseline tightened: ${total(baseline)} → ${total(tightened)} comments in ${Object.keys(tightened).length} files.\n`
    );
    return;
  }

  if (shrunk.length > 0) {
    process.stdout.write(
      `Fewer comments than the baseline allows; run \`nub run check:comments --update\` to lock it in:\n${shrunk.join("\n")}\n`
    );
  }
  process.stdout.write(
    `Comment ratchet OK: ${total(current)} comments, baseline allows ${total(baseline)}.\n`
  );
};

main();
