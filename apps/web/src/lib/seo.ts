import type { ComponentProps } from "react";

export const SITE_NAME = "Phemera";
export const DEFAULT_ORIGIN = "https://phemera.link";
export const LOCALE = "en_US";

export const OG_IMAGE_SIZE = { height: 630, width: 1200 } as const;

export interface PageSeo {
  path: string;
  title: string;
  description: string;
  socialTitle?: string;
  image: { path: string; alt: string };
  crumb?: string;
  lang?: "en" | "es";
  alternates?: { lang: "en" | "es"; path: string }[];
}

export const PAGES = {
  home: {
    description:
      "Send files and messages to nearby devices, encrypted in your browser before upload, with no account or app. Plans add links for anyone farther away.",
    image: {
      alt: "Phemera: share files and messages, encrypted end to end.",
      path: "/og/home.png",
    },
    path: "/",
    socialTitle: "Phemera: share files and messages, encrypted end to end",
    title: "Phemera: encrypted file and message sharing in your browser",
  },
  about: {
    crumb: "About",
    description:
      "Why Phemera encrypts every message and file on your device, shares nearby without an account, and how it compares with WeTransfer and Dropbox.",
    image: {
      alt: "About Phemera: sharing, with privacy built in.",
      path: "/og/about.png",
    },
    path: "/about",
    socialTitle: "Sharing, with privacy built in",
    title: "About Phemera: sharing with privacy built in",
  },
  pricing: {
    crumb: "Pricing",
    description:
      "Compare Phemera’s plans side by side. Nearby sharing is free and encrypted; paid plans add saved devices, links, bigger files and teams.",
    image: {
      alt: "Phemera pricing: free nearby, plans for everything farther.",
      path: "/og/pricing.png",
    },
    path: "/pricing",
    socialTitle: "Free nearby. Plans for everything farther.",
    title: "Phemera pricing: free nearby, plans for links and teams",
  },
  security: {
    crumb: "Security",
    description:
      "How Phemera keeps files private: AES-256-GCM and XChaCha20 encryption in the browser, keys that never reach the server, and what metadata remains visible.",
    image: {
      alt: "Phemera security: every message and file is encrypted in the browser.",
      path: "/og/security.png",
    },
    path: "/security",
    socialTitle: "Security is not a mode",
    title: "Security: how Phemera encrypts your files",
  },
  privacy: {
    alternates: [
      { lang: "en", path: "/privacy" },
      { lang: "es", path: "/es/privacidad" },
    ],
    crumb: "Privacy",
    description:
      "What personal data Phemera handles and why, who receives it, how long it's kept, and how to use your privacy rights in the US, EU, Mexico and beyond.",
    image: {
      alt: "Phemera privacy notice: what we collect, and what we can't read.",
      path: "/og/privacy.png",
    },
    path: "/privacy",
    socialTitle: "Privacy notice",
    title: "Privacy notice | Phemera",
  },
  privacyEs: {
    alternates: [
      { lang: "en", path: "/privacy" },
      { lang: "es", path: "/es/privacidad" },
    ],
    crumb: "Aviso de privacidad",
    description:
      "Qué datos personales trata Phemera y para qué, quién los recibe, cuánto tiempo se conservan y cómo ejercer tus derechos ARCO y de privacidad.",
    image: {
      alt: "Aviso de privacidad de Phemera: qué datos tratamos y cuáles no podemos leer.",
      path: "/og/privacidad.png",
    },
    lang: "es",
    path: "/es/privacidad",
    socialTitle: "Aviso de privacidad",
    title: "Aviso de privacidad | Phemera",
  },
  terms: {
    alternates: [
      { lang: "en", path: "/terms" },
      { lang: "es", path: "/es/terminos" },
    ],
    crumb: "Terms",
    description:
      "The rules for using Phemera: what you can share, what isn't allowed, how paid plans renew and cancel, and what we're responsible for.",
    image: {
      alt: "Phemera terms of service: the rules for sharing, and how plans work.",
      path: "/og/terms.png",
    },
    path: "/terms",
    socialTitle: "Terms of service",
    title: "Terms of service | Phemera",
  },
  termsEs: {
    alternates: [
      { lang: "en", path: "/terms" },
      { lang: "es", path: "/es/terminos" },
    ],
    crumb: "Términos del servicio",
    description:
      "Las reglas para usar Phemera: qué puedes compartir, qué no está permitido, cómo se renuevan y cancelan los planes y de qué respondemos.",
    image: {
      alt: "Términos del servicio de Phemera: las reglas para compartir y cómo funcionan los planes.",
      path: "/og/terminos.png",
    },
    lang: "es",
    path: "/es/terminos",
    socialTitle: "Términos del servicio",
    title: "Términos del servicio | Phemera",
  },
} as const satisfies Record<string, PageSeo>;

export const INDEXED_PAGES: PageSeo[] = [
  PAGES.home,
  PAGES.pricing,
  PAGES.about,
  PAGES.security,
  PAGES.privacy,
  PAGES.privacyEs,
  PAGES.terms,
  PAGES.termsEs,
];

const OG_LOCALES = { en: LOCALE, es: "es_MX" } as const;

export type MetaTag =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }
  | { "script:ld+json": Record<string, unknown> };

export interface LinkTag {
  rel: string;
  href: string;
  hrefLang?: string;
}

export interface HeadTags {
  meta: MetaTag[];
  links: LinkTag[];
}

export function siteOrigin(): string {
  const configured = import.meta.env?.VITE_WEBSITE_ORIGIN as string | undefined;
  return (configured || DEFAULT_ORIGIN).replace(/\/+$/u, "");
}

const absolute = (origin: string, path: string) =>
  path === "/" ? `${origin}/` : `${origin}${path}`;

function structuredData(page: PageSeo, origin: string) {
  const home = absolute(origin, "/");
  const organization = {
    "@id": `${home}#organization`,
    "@type": "Organization",
    logo: absolute(origin, "/brand/icon-512.png"),
    name: SITE_NAME,
    url: home,
  };
  const website = {
    "@id": `${home}#website`,
    "@type": "WebSite",
    description: PAGES.home.description,
    inLanguage: "en",
    name: SITE_NAME,
    publisher: { "@id": organization["@id"] },
    url: home,
  };

  if (page.path === "/") {
    return {
      "@context": "https://schema.org",
      "@graph": [
        organization,
        website,
        {
          "@type": "WebApplication",
          applicationCategory: "UtilitiesApplication",
          browserRequirements: "Requires JavaScript and a modern browser.",
          description: page.description,
          name: SITE_NAME,
          operatingSystem: "Any",
          url: home,
        },
      ],
    };
  }

  const url = absolute(origin, page.path);
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization,
      website,
      {
        "@id": `${url}#webpage`,
        "@type": "WebPage",
        breadcrumb: { "@id": `${url}#breadcrumb` },
        description: page.description,
        inLanguage: page.lang ?? "en",
        isPartOf: { "@id": website["@id"] },
        name: page.title,
        primaryImageOfPage: absolute(origin, page.image.path),
        url,
      },
      {
        "@id": `${url}#breadcrumb`,
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", item: home, name: SITE_NAME, position: 1 },
          { "@type": "ListItem", item: url, name: page.crumb, position: 2 },
        ],
      },
    ],
  };
}

export function pageHead(
  page: PageSeo,
  { canonical = true, origin = siteOrigin() } = {}
): HeadTags {
  const url = absolute(origin, page.path);
  const image = absolute(origin, page.image.path);
  const socialTitle = page.socialTitle ?? page.title;
  const lang = page.lang ?? "en";
  const alternates = canonical ? (page.alternates ?? []) : [];
  const englishAlternate = alternates.find(
    (alternate) => alternate.lang === "en"
  );

  return {
    links: [
      ...(canonical ? [{ href: url, rel: "canonical" }] : []),
      ...alternates.map((alternate) => ({
        href: absolute(origin, alternate.path),
        hrefLang: alternate.lang,
        rel: "alternate",
      })),
      ...(englishAlternate
        ? [
            {
              href: absolute(origin, englishAlternate.path),
              hrefLang: "x-default",
              rel: "alternate",
            },
          ]
        : []),
    ],
    meta: [
      { title: page.title },
      { content: page.description, name: "description" },
      { content: "index, follow, max-image-preview:large", name: "robots" },
      { content: SITE_NAME, property: "og:site_name" },
      { content: OG_LOCALES[lang], property: "og:locale" },
      ...alternates
        .filter((alternate) => alternate.lang !== lang)
        .map((alternate) => ({
          content: OG_LOCALES[alternate.lang],
          property: "og:locale:alternate",
        })),
      {
        content: page.path === "/" ? "website" : "article",
        property: "og:type",
      },
      { content: socialTitle, property: "og:title" },
      { content: page.description, property: "og:description" },
      ...(canonical ? [{ content: url, property: "og:url" }] : []),
      { content: image, property: "og:image" },
      { content: "image/png", property: "og:image:type" },
      { content: String(OG_IMAGE_SIZE.width), property: "og:image:width" },
      { content: String(OG_IMAGE_SIZE.height), property: "og:image:height" },
      { content: page.image.alt, property: "og:image:alt" },
      { content: "summary_large_image", name: "twitter:card" },
      { content: socialTitle, name: "twitter:title" },
      { content: page.description, name: "twitter:description" },
      { content: image, name: "twitter:image" },
      { content: page.image.alt, name: "twitter:image:alt" },
      { "script:ld+json": structuredData(page, origin) },
    ],
  };
}

export function privateHead(title = SITE_NAME): HeadTags {
  return {
    links: [],
    meta: [{ title }, { content: "noindex, nofollow", name: "robots" }],
  };
}

export const routeHead = (tags: HeadTags) =>
  tags as unknown as {
    meta: ComponentProps<"meta">[];
    links: ComponentProps<"link">[];
  };
