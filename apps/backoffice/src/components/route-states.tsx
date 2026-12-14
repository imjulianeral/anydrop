import { useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";

import { Button } from "#/components/motion/button/base.tsx";
import { Loader } from "#/components/motion/loader.tsx";

export function RouteError({ error }: ErrorComponentProps) {
  const router = useRouter();
  const message =
    error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div className="flex min-h-64 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-muted-foreground text-sm" role="alert">
        {message}
      </p>
      <Button
        variant="outline"
        onClick={() => {
          void router.invalidate();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

export function RoutePending() {
  return (
    <div className="flex min-h-64 flex-1 items-center justify-center p-6">
      <Loader label="Loading" variant="dots" />
    </div>
  );
}
