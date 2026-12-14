import { useState } from "react";
import type { ReactNode } from "react";

import { useAccountDevices } from "#/components/account-devices.tsx";
import { useAppSession } from "#/components/app-session.tsx";
import { StatefulButton } from "#/components/motion/button/stateful.tsx";
import { Loader } from "#/components/motion/loader.tsx";
import { attempt } from "#/lib/attempt.ts";
import { island } from "#/lib/island.ts";

export function SaveDeviceForLinks({ children }: { children: ReactNode }) {
  const { self } = useAppSession();
  const { signedIn, loading, current, saveThisDevice } = useAccountDevices();
  const [busy, setBusy] = useState(false);

  if (signedIn && loading) {
    return <Loader label="Checking this device" variant="dots" />;
  }
  if (current !== "unsaved") {
    return children;
  }

  const save = async () => {
    setBusy(true);
    await attempt(
      async () => {
        await saveThisDevice(self.display_name);
        island.notice({
          title: "Device saved",
          description: `${self.display_name} is now saved to your account.`,
          kind: "success",
        });
      },
      {
        onError: (caught) => island.error("Could not save this device", caught),
        onSettled: () => setBusy(false),
      }
    );
  };

  return (
    <section
      aria-label="Save this device to create links"
      className="flex flex-col gap-3"
    >
      <h2 className="text-foreground text-base font-semibold">Create a link</h2>
      <p className="text-muted-foreground text-sm leading-relaxed">
        Links come from a device saved to your account. Save{" "}
        <span className="text-foreground font-medium">{self.display_name}</span>{" "}
        to create links from it.
      </p>
      <StatefulButton
        type="button"
        state={busy ? "loading" : "idle"}
        loadingText="Saving"
        disabled={busy}
        onClick={() => void save()}
      >
        Save this device
      </StatefulButton>
    </section>
  );
}
