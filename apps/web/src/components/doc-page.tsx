import { Link } from "@tanstack/react-router";
import { useEffect } from "react";
import type { ReactNode } from "react";

export type DocLanguage = "en" | "es";

const LABELS = {
  en: {
    about: "About",
    home: "Home",
    nav: "About Phemera",
    pricing: "Pricing",
    privacy: "Privacy",
    security: "Security",
    terms: "Terms",
  },
  es: {
    about: "Acerca de",
    home: "Inicio",
    nav: "Sobre Phemera",
    pricing: "Precios",
    privacy: "Privacidad",
    security: "Seguridad",
    terms: "Términos",
  },
} as const;

export function DocLinks({ lang = "en" }: { lang?: DocLanguage }) {
  const labels = LABELS[lang];
  return (
    <nav
      aria-label={labels.nav}
      className="text-muted-foreground flex items-center gap-4 text-sm"
    >
      <Link className="hover:text-foreground" to="/pricing">
        {labels.pricing}
      </Link>
      <Link className="hover:text-foreground" to="/security">
        {labels.security}
      </Link>
      <Link
        className="hover:text-foreground"
        to={lang === "es" ? "/es/privacidad" : "/privacy"}
      >
        {labels.privacy}
      </Link>
      <Link
        className="hover:text-foreground"
        to={lang === "es" ? "/es/terminos" : "/terms"}
      >
        {labels.terms}
      </Link>
      <Link className="hover:text-foreground" to="/about">
        {labels.about}
      </Link>
    </nav>
  );
}

function useDocumentLanguage(lang: DocLanguage) {
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.lang;
    root.lang = lang;
    return () => {
      root.lang = previous;
    };
  }, [lang]);
}

export function DocPage({
  title,
  lead,
  lang = "en",
  alternate,
  children,
}: {
  title: string;
  lead: string;
  lang?: DocLanguage;
  alternate?: {
    to: "/privacy" | "/es/privacidad" | "/terms" | "/es/terminos";
    label: string;
    lang: DocLanguage;
  };
  children: ReactNode;
}) {
  useDocumentLanguage(lang);
  return (
    <main className="bg-background text-foreground flex min-h-svh flex-col px-6 py-8 sm:py-12">
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-12">
        <header className="flex items-center justify-between gap-4">
          <Link to="/" className="text-sm font-medium">
            {LABELS[lang].home}
          </Link>
          {alternate ? (
            <Link
              to={alternate.to}
              hrefLang={alternate.lang}
              lang={alternate.lang}
              className="text-muted-foreground hover:text-foreground text-sm"
            >
              {alternate.label}
            </Link>
          ) : null}
        </header>
        <article className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            <h1 className="text-3xl font-semibold tracking-tight text-balance">
              {title}
            </h1>
            <p className="text-muted-foreground text-lg leading-relaxed">
              {lead}
            </p>
          </div>
          {children}
        </article>
      </div>
      <footer className="mt-auto flex justify-end pt-12">
        <DocLinks lang={lang} />
      </footer>
    </main>
  );
}

export function DocSection({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className="flex scroll-mt-8 flex-col gap-3"
    >
      <h2
        id={id ? `${id}-title` : undefined}
        className="text-xl font-semibold tracking-tight text-balance"
      >
        {title}
      </h2>
      <div className="text-muted-foreground flex flex-col gap-3 text-base leading-relaxed">
        {children}
      </div>
    </section>
  );
}

export function DocFacts({
  items,
}: {
  items: { term: string; detail: ReactNode }[];
}) {
  return (
    <dl className="flex flex-col gap-3">
      {items.map(({ term, detail }) => (
        <div key={term} className="flex flex-col gap-1">
          <dt className="text-foreground font-medium">{term}</dt>
          <dd>{detail}</dd>
        </div>
      ))}
    </dl>
  );
}

export function DocContents({
  label,
  sections,
}: {
  label: string;
  sections: { id: string; title: string }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-col gap-2">
      <p className="text-foreground text-sm font-medium">{label}</p>
      <ol className="text-muted-foreground list-decimal space-y-1 pl-5 text-sm sm:columns-2 sm:gap-x-12">
        {sections.map((section) => (
          <li key={section.id} className="break-inside-avoid">
            <a
              className="hover:text-foreground underline-offset-4 hover:underline"
              href={`#${section.id}`}
            >
              {section.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
