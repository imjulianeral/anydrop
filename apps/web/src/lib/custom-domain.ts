import { authRequest } from "#/lib/auth.ts";

export type CustomDomainStatus = "active" | "pending" | "failed";

export interface CustomDomain {
  hostname: string;
  status: CustomDomainStatus;
  primary: boolean;
  errors: string[];
  txt: { name: string; value: string } | null;
}

export type CustomDomainAccess = "owner" | "member" | "none";

export interface CustomDomainResponse {
  domains: CustomDomain[];
  allowed: number;
  access: CustomDomainAccess;
  setup: { target: string };
}

const path = (hostname: string) =>
  `custom_domains/${encodeURIComponent(hostname)}`;

export const getCustomDomains = () =>
  authRequest<CustomDomainResponse>("custom_domains");

export const connectCustomDomain = (csrfToken: string, hostname: string) =>
  authRequest<CustomDomainResponse>("custom_domains", csrfToken, { hostname });

export const makePrimaryCustomDomain = (csrfToken: string, hostname: string) =>
  authRequest<CustomDomainResponse>(
    `${path(hostname)}/primary`,
    csrfToken,
    undefined,
    "PUT"
  );

export const removeCustomDomain = (csrfToken: string, hostname: string) =>
  authRequest<CustomDomainResponse>(
    path(hostname),
    csrfToken,
    undefined,
    "DELETE"
  );
