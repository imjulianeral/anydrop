import "react";

declare module "react" {
  interface CSSProperties {
    // oxlint-disable-next-line typescript/consistent-indexed-object-style -- Augmenting React's interface needs an index signature.
    [property: `--${string}`]: string | number | undefined;
  }
}
