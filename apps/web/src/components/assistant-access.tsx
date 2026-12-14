import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { useAccountDevices } from "#/components/account-devices.tsx";
import { useAccountSession } from "#/components/account-session.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { StatefulButton } from "#/components/motion/button/stateful.tsx";
import { Input } from "#/components/motion/input.tsx";
import { createAssistant } from "#/lib/account-devices.ts";
import { attempt } from "#/lib/attempt.ts";
import { PLAN_LABELS } from "#/lib/billing.ts";
import { apiBase } from "#/lib/config.ts";
import { island } from "#/lib/island.ts";
import { FEATURE_TIERS, planIncludes } from "#/lib/plan-gates.ts";

const MAX_NAME_LENGTH = 40;

const mcpUrl = () => `${apiBase || globalThis.location.origin}/mcp`;

const connectCommand = (token: string) =>
  `claude mcp add --transport http phemera "${mcpUrl()}" --header "Authorization: Bearer ${token}"`;

export function AssistantAccess() {
  const { session, refresh: refreshSession } = useAccountSession();
  const { refresh: refreshDevices } = useAccountDevices();
  const [name, setName] = useState("Claude");
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!planIncludes(session?.user?.effective_plan, "mcp")) {
    return (
      <p className="text-muted-foreground text-sm leading-relaxed">
        Let an AI assistant create links and send to your devices through the
        MCP server. It comes with the {PLAN_LABELS[FEATURE_TIERS.mcp]} plan.{" "}
        <Link
          to="/pricing"
          className="text-foreground rounded-sm underline underline-offset-4"
        >
          Compare the plans
        </Link>
      </p>
    );
  }

  if (token) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed">
          Access for {name.trim()} is ready. Copy the command now: the token
          isn’t shown again.
        </p>
        <code className="bg-muted rounded-xl p-3 text-xs leading-relaxed break-all">
          {connectCommand(token)}
        </code>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() =>
            attempt(
              async () => {
                await navigator.clipboard.writeText(connectCommand(token));
                setCopied(true);
              },
              {
                onError: (caught) =>
                  island.error("Could not copy the command", caught),
              }
            )
          }
        >
          {copied ? "Copied" : "Copy command"}
        </Button>
        <p className="text-muted-foreground text-xs leading-relaxed">
          Treat the token like a password: whoever holds it can act as this
          device. Phemera’s server reads what you send to and from an assistant.
          Remove the device above to end its access.
        </p>
      </div>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      aria-busy={busy}
      onSubmit={async (event) => {
        event.preventDefault();
        if (name.trim() === "") {
          return;
        }
        setBusy(true);
        await attempt(
          async () => {
            const current = await refreshSession();
            const created = await createAssistant(
              current.csrf_token,
              name.trim()
            );
            setToken(created.token);
            await refreshDevices();
          },
          {
            onError: (caught) =>
              island.error("Could not create assistant access", caught),
            onSettled: () => setBusy(false),
          }
        );
      }}
    >
      <p className="text-muted-foreground text-xs leading-relaxed">
        Let an AI assistant such as Claude create links, read their activity and
        send to your devices through the MCP server.
      </p>
      <Input
        label="Assistant’s name"
        value={name}
        maxLength={MAX_NAME_LENGTH}
        disabled={busy}
        onChange={setName}
      />
      <StatefulButton
        type="submit"
        variant="secondary"
        className="w-full"
        state={busy ? "loading" : "idle"}
        loadingText="Creating access"
        disabled={busy || name.trim() === ""}
      >
        Create access
      </StatefulButton>
    </form>
  );
}
