import { GitHubIcon } from "#/components/account/github-icon.tsx";
import { GoogleIcon } from "#/components/account/google-icon.tsx";
import type { OAuthProvider } from "#/lib/auth.ts";

export function ProviderIcon({ provider }: { provider: OAuthProvider }) {
  return provider === "google" ? <GoogleIcon /> : <GitHubIcon />;
}
