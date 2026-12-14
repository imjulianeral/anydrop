const forwardedTags = ["utm_source", "utm_campaign"] as const;

export const visitParams = (
  location:
    | Pick<Location, "origin" | "search">
    | undefined = globalThis.location,
  referrer: string | undefined = globalThis.document?.referrer
): Record<string, string> => {
  const params: Record<string, string> = {};
  if (!location) {
    return params;
  }
  if (referrer && URL.canParse(referrer)) {
    const { origin } = new URL(referrer);
    if (origin !== location.origin && origin !== "null") {
      params.ref = origin;
    }
  }
  const search = new URLSearchParams(location.search);
  for (const tag of forwardedTags) {
    const value = search.get(tag)?.trim();
    if (value) {
      params[tag] = value;
    }
  }
  return params;
};

export const visitQuery = (params: Record<string, string>): string => {
  const query = new URLSearchParams(params).toString();
  return query === "" ? "" : `?${query}`;
};
