/** Apex domain for the website. The zone must exist in the Cloudflare account. */
export const websiteDomain = "phemera.link";

/** Public hostname of the API Worker. */
export const apiDomain = `api.${websiteDomain}`;

export const websiteOrigin = `https://${websiteDomain}`;
