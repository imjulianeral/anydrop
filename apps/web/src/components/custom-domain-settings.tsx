import { useEffect, useState } from "react";

import { useAccountSession } from "#/components/account-session.tsx";
import { AnimatedBadge } from "#/components/motion/animated-badge.tsx";
import type { AnimatedBadgeStatus } from "#/components/motion/animated-badge.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { StatefulButton } from "#/components/motion/button/stateful.tsx";
import { Input } from "#/components/motion/input.tsx";
import { Loader } from "#/components/motion/loader.tsx";
import { Copy } from "#/components/rune-icons.tsx";
import { attempt } from "#/lib/attempt.ts";
import {
  connectCustomDomain,
  getCustomDomains,
  makePrimaryCustomDomain,
  removeCustomDomain,
} from "#/lib/custom-domain.ts";
import type {
  CustomDomain,
  CustomDomainResponse,
  CustomDomainStatus,
} from "#/lib/custom-domain.ts";
import { island } from "#/lib/island.ts";

const STATUS: Record<
  CustomDomainStatus,
  { label: string; badge: AnimatedBadgeStatus }
> = {
  active: { label: "Active", badge: "success" },
  pending: { label: "Waiting for DNS", badge: "warning" },
  failed: { label: "Couldn’t verify", badge: "danger" },
};

export function CustomDomainSettings() {
  const { refresh } = useAccountSession();
  const [state, setState] = useState<CustomDomainResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hostname, setHostname] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void attempt(
      async () => {
        const response = await getCustomDomains();
        if (active) {
          setState(response);
        }
      },
      {
        onError: (caught) => {
          if (active) {
            setLoadError(
              caught instanceof Error
                ? caught.message
                : "Could not load your custom domains."
            );
          }
        },
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const run = async (
    key: string,
    task: () => Promise<CustomDomainResponse>,
    failure: string,
    onDone?: (response: CustomDomainResponse) => void
  ) => {
    setBusy(key);
    await attempt(
      async () => {
        const response = await task();
        setState(response);
        onDone?.(response);
      },
      {
        onError: (caught) => island.error(failure, caught),
        onSettled: () => setBusy(null),
      }
    );
  };

  const csrf = async () => {
    const latest = await refresh();
    return latest.csrf_token;
  };

  if (loadError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {loadError}
      </p>
    );
  }
  if (!state) {
    return <Loader label="Loading your custom domains" variant="dots" />;
  }
  if (state.access === "none") {
    return null;
  }

  const { domains, allowed, access, setup } = state;
  const owner = access === "owner";
  const canAdd = owner && domains.length < allowed;

  const check = (domain: CustomDomain) =>
    run(
      `check:${domain.hostname}`,
      getCustomDomains,
      "Could not check the domain",
      (response) => {
        const checked = response.domains.find(
          (candidate) => candidate.hostname === domain.hostname
        );
        if (checked?.status === "active") {
          island.success("Domain active", checked.hostname);
        }
      }
    );

  return (
    <div className="flex flex-col gap-4">
      {domains.length === 0 && !owner ? (
        <p className="text-muted-foreground text-sm leading-relaxed">
          Your team’s links use the Phemera domain. Only the team owner can
          connect your own.
        </p>
      ) : null}

      {owner ? <Allowance used={domains.length} allowed={allowed} /> : null}

      {domains.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {domains.map((domain) => (
            <DomainRow
              key={domain.hostname}
              domain={domain}
              target={setup.target}
              owner={owner}
              several={domains.length > 1}
              busy={busy}
              onCheck={() => void check(domain)}
              onPrimary={() =>
                void run(
                  `primary:${domain.hostname}`,
                  async () =>
                    makePrimaryCustomDomain(await csrf(), domain.hostname),
                  "Could not change the primary domain"
                )
              }
              onRemove={() =>
                void run(
                  `remove:${domain.hostname}`,
                  async () => removeCustomDomain(await csrf(), domain.hostname),
                  "Could not remove the domain"
                )
              }
            />
          ))}
        </ul>
      ) : null}

      {canAdd ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(
              "connect",
              async () => connectCustomDomain(await csrf(), hostname),
              "Could not connect the domain",
              () => setHostname("")
            );
          }}
        >
          {domains.length === 0 ? (
            <p className="text-muted-foreground text-xs leading-relaxed">
              Share links on a subdomain you own, like{" "}
              <span className="font-mono">links.acme.com/s/CODE</span>.
            </p>
          ) : null}
          <Input
            label={domains.length === 0 ? "Hostname" : "Another hostname"}
            value={hostname}
            placeholder="links.acme.com"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
            disabled={busy !== null}
            onChange={setHostname}
          />
          <StatefulButton
            type="submit"
            className="w-fit self-end"
            state={busy === "connect" ? "loading" : "idle"}
            loadingText="Connecting"
            disabled={busy !== null || hostname.trim() === ""}
          >
            Connect
          </StatefulButton>
        </form>
      ) : null}
    </div>
  );
}

function Allowance({ used, allowed }: { used: number; allowed: number }) {
  if (allowed === 0) {
    return (
      <p className="text-muted-foreground text-xs leading-relaxed">
        Custom domains are part of the Team and Multi Team plans. Choose one
        under Plan &amp; billing in your account.
      </p>
    );
  }
  if (used >= allowed && allowed > 0) {
    return (
      <p className="text-muted-foreground text-xs leading-relaxed">
        You’re using all {allowed} {allowed === 1 ? "domain" : "domains"} your
        plan covers. Multi Team covers 10 and sells more under Plan &amp;
        billing.
      </p>
    );
  }
  return (
    <p className="text-muted-foreground text-xs tabular-nums">
      {used} of {allowed} {allowed === 1 ? "domain" : "domains"}
    </p>
  );
}

function DomainRow({
  domain,
  target,
  owner,
  several,
  busy,
  onCheck,
  onPrimary,
  onRemove,
}: {
  domain: CustomDomain;
  target: string;
  owner: boolean;
  several: boolean;
  busy: string | null;
  onCheck: () => void;
  onPrimary: () => void;
  onRemove: () => void;
}) {
  const active = domain.status === "active";

  return (
    <li className="flex flex-col gap-3 border-b pb-3 last:border-b-0 last:pb-0">
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-mono text-sm">{domain.hostname}</span>
          {several && domain.primary ? (
            <span className="text-muted-foreground shrink-0 text-xs">
              Primary
            </span>
          ) : null}
        </span>
        <AnimatedBadge
          size="sm"
          showIcon={false}
          status={STATUS[domain.status].badge}
        >
          {STATUS[domain.status].label}
        </AnimatedBadge>
      </div>

      {active && domain.primary ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          New links from your team open on{" "}
          <span className="font-mono">{domain.hostname}</span>. Links made
          earlier keep their address.
        </p>
      ) : null}
      {active ? null : (
        <DnsSetup domain={domain} target={target} owner={owner} />
      )}

      {owner ? (
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" disabled={busy !== null} onClick={onRemove}>
            Remove
          </Button>
          {active && !domain.primary ? (
            <StatefulButton
              variant="secondary"
              state={busy === `primary:${domain.hostname}` ? "loading" : "idle"}
              loadingText="Saving"
              disabled={busy !== null}
              onClick={onPrimary}
            >
              Use for new links
            </StatefulButton>
          ) : null}
          {active ? null : (
            <StatefulButton
              state={busy === `check:${domain.hostname}` ? "loading" : "idle"}
              loadingText="Checking"
              disabled={busy !== null}
              onClick={onCheck}
            >
              Check again
            </StatefulButton>
          )}
        </div>
      ) : null}
    </li>
  );
}

function DnsSetup({
  domain,
  target,
  owner,
}: {
  domain: CustomDomain;
  target: string;
  owner: boolean;
}) {
  if (domain.status === "failed") {
    return (
      <p className="text-destructive text-xs leading-relaxed">
        Cloudflare stopped trying to verify this hostname.
        {owner ? " Remove it and connect it again." : ""}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted-foreground text-xs leading-relaxed">
        Add this record at your DNS provider. Verification and the certificate
        usually take a few minutes after it’s in place.
      </p>
      <dl className="bg-muted grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2.5 text-xs">
        <DnsRow label="Type" value="CNAME" />
        <DnsRow label="Name" value={domain.hostname} copyable />
        <DnsRow label="Target" value={target} copyable />
        {domain.txt ? (
          <>
            <DnsRow label="TXT name" value={domain.txt.name} copyable />
            <DnsRow label="TXT value" value={domain.txt.value} copyable />
          </>
        ) : null}
      </dl>
      {domain.txt ? (
        <p className="text-muted-foreground text-xs leading-relaxed">
          Only add the TXT record if the CNAME sits behind another proxy, such
          as Cloudflare in your own account.
        </p>
      ) : null}
      {domain.errors.length > 0 ? (
        <ul className="text-muted-foreground list-disc pl-4 text-xs leading-relaxed">
          {domain.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function DnsRow({
  label,
  value,
  copyable = false,
}: {
  label: string;
  value: string;
  copyable?: boolean;
}) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-mono">{value}</dd>
      <dd>
        {copyable ? (
          <button
            type="button"
            aria-label={`Copy ${label.toLowerCase()}`}
            className="text-muted-foreground hover:text-foreground flex size-6 cursor-pointer items-center justify-center rounded-md focus-visible:outline-2"
            onClick={() =>
              void attempt(
                async () => {
                  await navigator.clipboard.writeText(value);
                  island.success("Copied", value);
                },
                { onError: (caught) => island.error("Could not copy", caught) }
              )
            }
          >
            <Copy aria-hidden="true" className="size-3.5" />
          </button>
        ) : null}
      </dd>
    </>
  );
}
