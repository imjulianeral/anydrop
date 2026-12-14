import {
  DocContents,
  DocFacts,
  DocPage,
  DocSection,
} from "#/components/doc-page.tsx";
import {
  CONTROLLER,
  EU_REPRESENTATIVE,
  MERCHANT_OF_RECORD,
  PRIVACY_EMAIL,
  PRIVACY_UPDATED,
  UK_REPRESENTATIVE,
} from "#/lib/legal.ts";

const SECTIONS = [
  { id: "who", title: "Who is responsible" },
  { id: "summary", title: "The short version" },
  { id: "data", title: "What we collect and why" },
  { id: "storage", title: "Cookies and browser storage" },
  { id: "bases", title: "Legal bases" },
  { id: "recipients", title: "Who receives data" },
  { id: "transfers", title: "International transfers" },
  { id: "retention", title: "How long we keep data" },
  { id: "rights", title: "Your rights" },
  { id: "regions", title: "Region-specific information" },
  { id: "children", title: "Children" },
  { id: "security", title: "Security" },
  { id: "changes", title: "Changes to this notice" },
] as const;

const title = (id: (typeof SECTIONS)[number]["id"]) =>
  SECTIONS.find((section) => section.id === id)?.title ?? id;

const email = (
  <a className="text-foreground underline" href={`mailto:${PRIVACY_EMAIL}`}>
    {PRIVACY_EMAIL}
  </a>
);

const creemPrivacy = (
  <a
    className="text-foreground underline"
    href={MERCHANT_OF_RECORD.privacy}
    rel="noopener"
    target="_blank"
  >
    privacy notice
  </a>
);

const updated = new Date(`${PRIVACY_UPDATED}T00:00:00Z`).toLocaleDateString(
  "en-US",
  { day: "numeric", month: "long", timeZone: "UTC", year: "numeric" }
);

export function PrivacyPage() {
  return (
    <DocPage
      title="Privacy notice"
      lead="What personal data Phemera handles, why, who else receives it, how long it is kept, and how to use your rights, wherever you live."
      alternate={{ label: "Leer en español", lang: "es", to: "/es/privacidad" }}
    >
      <p className="text-muted-foreground text-sm">
        Last updated {updated}. This notice covers phemera.link, team link
        domains that point to Phemera, the Phemera API and its MCP server. The
        Spanish version is the privacy notice (aviso de privacidad) for Mexico.
      </p>

      <DocContents label="Contents" sections={[...SECTIONS]} />

      <DocSection id="who" title={title("who")}>
        <p>
          Phemera is run by {CONTROLLER.name}, an individual, who is the
          controller of your personal data (the “responsable” under Mexican law)
          and is referred to as “we” in this notice. Phemera operates remotely
          and is established in Mexico.
        </p>
        <p>
          For anything about privacy, including requests to use your rights,
          write to {email}. We have not appointed a data protection officer;
          that address reaches the person responsible for privacy.
        </p>
        <p>
          Representative in the European Union (GDPR Art. 27):{" "}
          {EU_REPRESENTATIVE}. Representative in the United Kingdom:{" "}
          {UK_REPRESENTATIVE}.
        </p>
      </DocSection>

      <DocSection id="summary" title={title("summary")}>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Messages and files are encrypted in your browser before upload. We
            store them, but we can’t read them. The one exception is a device
            you connect to an AI assistant through our MCP server, described
            below.
          </li>
          <li>
            You can share without an account. If you create one, we hold your
            name and the sign-in details you choose.
          </li>
          <li>
            We don’t sell personal data, share it for targeted advertising, show
            ads or use tracking cookies.
          </li>
          <li>
            Shared items last 7 days at most, and we delete what’s left of them
            on a fixed schedule.
          </li>
        </ul>
      </DocSection>

      <DocSection id="data" title={title("data")}>
        <p>
          We collect only what each feature needs. Most of it comes from you or
          your browser; Cloudflare adds the country a request comes from.
        </p>
        <DocFacts
          items={[
            {
              detail: (
                <>
                  Each browser that opens Phemera becomes a device: a random ID,
                  a display name (generated, and you can change it), the kind of
                  device (phone, tablet or computer), a public encryption key,
                  the time it was last seen, a room code if you join a room, and
                  a one-way hash of its IP address. The hash lets devices on the
                  same network find each other; we don’t store the address
                  itself. Why: to run nearby sharing and deliver what you send.
                </>
              ),
              term: "Using Phemera, with or without an account",
            },
            {
              detail: (
                <>
                  Your browser encrypts the content, the file name and the file
                  type before upload. We store the encrypted data, its size,
                  whether it’s a file or a message, the sending and receiving
                  device IDs, when it was sent, when it expires and how often it
                  was opened. The key stays in the link (after the #, which
                  browsers never send to us) or is encrypted for the receiving
                  device. Why: to deliver the item and enforce its limits.
                </>
              ),
              term: "Messages and files you send",
            },
            {
              detail: (
                <>
                  Before encrypting a file, your browser computes fingerprints
                  of it (MD5 and SHA-256). We compare them with public lists of
                  known malware, such as abuse.ch MalwareBazaar. If nothing
                  matches, the fingerprints are discarded at once. If one
                  matches, the upload is blocked automatically and we keep a
                  record of the match (the fingerprint, the list, the category,
                  the device ID and the time). Why: to keep Phemera from
                  spreading harmful files. You can ask us to review a block.
                </>
              ),
              term: "Safety checks on uploads",
            },
            {
              detail: (
                <>
                  When you shorten a web address, we store the address in a form
                  we can read, because we need it to redirect visitors. We check
                  it against Google Web Risk, which means Google receives the
                  address. A password on a short link is stored only as a salted
                  hash.
                </>
              ),
              term: "Short links to web addresses",
            },
            {
              detail: (
                <>
                  When someone opens a link, we count it for the link’s owner:
                  the country (from Cloudflare), the kind of device, the
                  operating system, the referring site, campaign tags in the
                  address (utm_source and utm_campaign) and the hour. To count
                  unique visitors we compute a short hash of the IP address, the
                  browser’s user agent and a random value that changes every
                  day; the value and the hashes are deleted daily, so visitors
                  can’t be recognized from one day to the next. We don’t store
                  visitors’ IP addresses. Link owners see totals only.
                </>
              ),
              term: "People who open your links",
            },
            {
              detail: (
                <>
                  An account is optional. It holds your name, and depending on
                  how you sign in: your Google or GitHub account ID, email
                  address and profile picture (Google sign-in asks only for your
                  email and basic profile; GitHub sign-in reads your public
                  profile and email addresses to find your verified primary one,
                  and we keep only that one), your passkeys’ public keys with
                  their names, the authenticator model and the time each was
                  last used, or your email address with a password, which we
                  keep only as an Argon2id hash. If you sign in with email, we
                  send you a link to confirm the address and another if you ask
                  to reset the password. To slow down password guessing, we
                  count recent sign-in attempts per email address and per
                  network, as hashed counters. We also keep which devices you
                  saved to the account. Why: to sign you in, keep your account
                  yours, and let your devices reach each other.
                </>
              ),
              term: "Accounts",
            },
            {
              detail: (
                <>
                  The team name, members’ names and email addresses, the email
                  addresses you invite and who invited them, custom domains, and
                  the link page design (title, colors and any logo or background
                  image you upload). We send invitations by email through
                  Cloudflare.
                </>
              ),
              term: "Teams",
            },
            {
              detail: (
                <>
                  Paid plans are sold by Creem, our merchant of record, which
                  collects your card, billing address and tax details directly
                  at checkout; we never see card numbers. When you check out we
                  give Creem your email address (or your Creem customer ID, once
                  you have one) and your account ID. We receive your Creem
                  customer ID, plan, billing interval, how many extra domains
                  you buy, subscription status and renewal date, and the amount,
                  currency and date of each payment. On the free plan we count
                  the bytes uploaded per day from each network, keyed by a hash
                  of its IP address, to enforce the daily limit.
                </>
              ),
              term: "Plans and payments",
            },
            {
              detail: (
                <>
                  If you connect an AI assistant to Phemera through our MCP
                  server, the assistant’s device gets an encryption key that our
                  server holds. Our server can therefore read what is sent to or
                  from that device, and it passes that content to the assistant
                  you connected. Devices in a browser are not affected.
                </>
              ),
              term: "AI assistants (MCP)",
            },
            {
              detail: (
                <>
                  Daily counts per device: links created, opens, downloads,
                  items sent and received, and bytes. They power your dashboard.
                  Our hosting providers also process IP addresses and request
                  details to deliver the site and protect it from attacks, and
                  keep short-lived operational logs.
                </>
              ),
              term: "Usage statistics and technical data",
            },
          ]}
        />
        <p>
          We don’t ask for sensitive data, such as health, religion or biometric
          data. Anything inside an encrypted message or file stays unreadable to
          us. We don’t use your data to train AI models, and we don’t make
          decisions about you by profiling. The only automated decision is the
          malware check above.
        </p>
      </DocSection>

      <DocSection id="storage" title={title("storage")}>
        <p>
          Phemera sets one cookie, <code>_phemera_account</code>, when you sign
          in. It keeps you signed in for up to 7 days and protects your account
          against cross-site requests. The browser also keeps, on your device
          only: this device’s ID and encryption keys, the keys of links you
          created (so you can reopen them), your history of sent items, your
          theme, and a cached copy of the app so it loads offline.
        </p>
        <p>
          All of this is strictly necessary for features you use, so we don’t
          ask for consent to it. There are no analytics, advertising or
          third-party tracking cookies. Because we don’t track you across sites,
          Do Not Track and Global Privacy Control signals have nothing to switch
          off. We treat Global Privacy Control as a request to opt out of any
          sale or sharing anyway.
        </p>
      </DocSection>

      <DocSection id="bases" title={title("bases")}>
        <p>Where laws such as the GDPR require a legal basis, ours are:</p>
        <DocFacts
          items={[
            {
              detail:
                "Running nearby sharing, links, accounts, teams and paid plans that you ask for.",
              term: "Performing our contract with you",
            },
            {
              detail:
                "Keeping the service secure, screening uploads and short links for harm, preventing abuse, showing link owners aggregated statistics, and improving Phemera from aggregated usage counts. We have weighed these interests against yours; you can object at any time.",
              term: "Legitimate interests",
            },
            {
              detail:
                "Keeping billing and tax records, and answering lawful requests from authorities.",
              term: "Legal obligations",
            },
          ]}
        />
        <p>
          We don’t currently rely on consent. If we ever do, you can withdraw it
          at any time without affecting what came before.
        </p>
      </DocSection>

      <DocSection id="recipients" title={title("recipients")}>
        <p>
          These providers process personal data for us, under contract, except
          where noted:
        </p>
        <DocFacts
          items={[
            {
              detail:
                "Hosting, content delivery, file storage (R2), our servers, email sending, custom domains, and attack protection.",
              term: "Cloudflare, Inc. (United States)",
            },
            {
              detail: "Our database, hosted in the eastern United States.",
              term: "PlanetScale, Inc. (United States)",
            },
            {
              detail: (
                <>
                  Sells paid plans as our merchant of record. For the sale
                  itself, the payment, tax and invoicing, and fraud prevention,
                  Creem is an independent controller under its own{" "}
                  {creemPrivacy}, which also explains how to use your rights
                  with it.
                </>
              ),
              term: `${MERCHANT_OF_RECORD.entity}, trading as ${MERCHANT_OF_RECORD.name} (${MERCHANT_OF_RECORD.country})`,
            },
            {
              detail:
                "Google sign-in, if you choose it, and Web Risk checks of short-link addresses.",
              term: "Google LLC (United States)",
            },
            {
              detail: "GitHub sign-in, if you choose it.",
              term: "GitHub, Inc. (United States)",
            },
          ]}
        />
        <p>
          We download malware lists from abuse.ch without sending it any of your
          data. We also disclose personal data when the law requires it, to
          protect people’s safety or our rights, or as part of a transfer of the
          service to a new owner, who would remain bound by this notice. We
          don’t sell personal data and don’t share it for targeted advertising.
        </p>
      </DocSection>

      <DocSection id="transfers" title={title("transfers")}>
        <p>
          We are in Mexico, and our database and providers are mainly in the
          United States; Cloudflare also serves Phemera from data centers around
          the world. Creem is in Estonia, in the European Union. When data
          leaves the European Economic Area, the United Kingdom or Switzerland,
          we rely on the European Commission’s Standard Contractual Clauses
          (with the UK and Swiss addenda), or on the EU–U.S. Data Privacy
          Framework and its UK and Swiss extensions where a provider is
          certified. For Mexico, sending data to the providers that process it
          for us does not require your consent. Ask us at {email} for a copy of
          the safeguards.
        </p>
      </DocSection>

      <DocSection id="retention" title={title("retention")}>
        <DocFacts
          items={[
            {
              detail:
                "Deleted when the item expires, after 24 hours on the free plan and 7 days at most on paid plans. Storage clears any leftovers within 8 days.",
              term: "Encrypted files",
            },
            {
              detail: "Cleared when the item expires.",
              term: "Encrypted messages and keys held for recipients",
            },
            {
              detail: "Deleted 30 days after the item expires.",
              term: "Records of sent items (size, devices, times)",
            },
            {
              detail:
                "Deleted when they expire. Links you made permanent last until you delete them.",
              term: "Short links",
            },
            {
              detail:
                "Deleted after 90 days without use, with what they sent and received, unless they still own a live link.",
              term: "Devices without an account",
            },
            {
              detail:
                "Kept until you delete your account. Deleting it also cancels your subscription and removes your team if you own one, along with its domains and design. Its devices then follow the 90-day rule above.",
              term: "Accounts and saved devices",
            },
            {
              detail: "400 days.",
              term: "Link statistics and usage counts",
            },
            {
              detail:
                "Deleted daily. Free-plan upload counters: within 2 days.",
              term: "Visitor hashes and their daily value",
            },
            { detail: "1 year.", term: "Malware matches" },
            {
              detail:
                "Valid for 7 days; the record is deleted 90 days after it is accepted, revoked or expires.",
              term: "Team invitations",
            },
            { detail: "7 days.", term: "Sign-in sessions" },
            {
              detail:
                "Confirmation links work for 24 hours and reset links for 15 minutes, once each. An email sign-in whose address is never confirmed is deleted after 7 days, with its account if that was its only way to sign in.",
              term: "Email confirmation and password reset",
            },
            {
              detail:
                "Each counter covers 15 minutes and is deleted at the next cleanup.",
              term: "Sign-in attempt counters",
            },
            {
              detail:
                "Kept by Creem under its own obligations (7 years under Estonian accounting law), and by us for as long as tax law requires (5 years in Mexico).",
              term: "Billing records",
            },
          ]}
        />
      </DocSection>

      <DocSection id="rights" title={title("rights")}>
        <p>
          Wherever you live, you can ask us to: tell you what personal data we
          hold and send you a copy; correct it; delete it; send it to you in a
          portable format; restrict or object to how we use it; withdraw any
          consent; and have a person review an automated decision, such as a
          blocked upload. In Mexico these are your ARCO rights (access,
          rectification, cancellation and opposition), and you can also revoke
          consent and limit the use or disclosure of your data.
        </p>
        <p>
          Many of these you can do yourself: rename or remove devices, delete
          links, and delete your account under Sign-in &amp; security. For
          anything else, write to {email} from the email address on your
          account, or describe the device or links concerned. We may ask for
          information to confirm the request is yours, and we answer within the
          time the law where you live allows: for example one month under the
          GDPR, 20 business days under Mexican law and 45 days under US state
          laws. Using your rights is free and won’t lead to worse treatment.
        </p>
        <p>
          If we turn down a request, you can appeal by replying with “appeal”,
          and we’ll answer within the time your law allows. You can also
          complain to your data protection authority, as listed below. Someone
          you authorize may make a request for you, with proof of that
          authorization.
        </p>
      </DocSection>

      <DocSection id="regions" title={title("regions")}>
        <DocFacts
          items={[
            {
              detail: (
                <>
                  The GDPR, the UK GDPR and the Swiss Federal Act on Data
                  Protection give you the rights above. You can complain to the
                  supervisory authority where you live or work, such as the ICO
                  in the UK or the FDPIC in Switzerland. Our representatives are
                  listed under “Who is responsible”.
                </>
              ),
              term: "European Economic Area, United Kingdom and Switzerland",
            },
            {
              detail: (
                <>
                  This section is our notice for California and other US states
                  with privacy laws. In the past 12 months we collected:
                  identifiers (name, email address, device and account IDs,
                  hashed IP addresses); commercial information (plan and
                  subscription); internet activity (link-open statistics and
                  usage counts); coarse location (country only); and the
                  contents of messages and files, which are encrypted and which
                  we read only for devices connected to an AI assistant. We
                  collect them from you, your browser and the providers above,
                  for the purposes in this notice, and keep them for the periods
                  above. We disclose them to the providers listed for business
                  purposes. We have not sold or shared personal information for
                  cross-context behavioral advertising, and we don’t knowingly
                  sell or share data of anyone under 16. We don’t use sensitive
                  personal information to infer characteristics about you.
                  California residents may also ask about disclosures for direct
                  marketing; we make none.
                </>
              ),
              term: "United States",
            },
            {
              detail: (
                <>
                  Under the Federal Law on the Protection of Personal Data Held
                  by Private Parties (2025), the Spanish version of this notice
                  is our privacy notice. The data we need to provide the service
                  is processed for primary purposes. Improving Phemera from
                  aggregated usage counts is a secondary purpose; you can refuse
                  it at any time by writing to {email}, without affecting the
                  service. We process no sensitive data. If we don’t resolve
                  your request, you can turn to the Secretaría Anticorrupción y
                  Buen Gobierno.
                </>
              ),
              term: "Mexico",
            },
            {
              detail: (
                <>
                  If you live in Brazil (LGPD), Canada (PIPEDA and Quebec’s Law
                  25), Argentina, Colombia, Chile, Peru, Japan, South Korea,
                  Australia, New Zealand, India, Singapore, South Africa or
                  anywhere else with a privacy law, you have the rights that law
                  gives you, and we handle your data as this notice describes.
                  Write to {email} to use them, or complain to your local
                  authority, such as the ANPD in Brazil or the Office of the
                  Privacy Commissioner in Canada.
                </>
              ),
              term: "Everywhere else",
            },
          ]}
        />
      </DocSection>

      <DocSection id="children" title={title("children")}>
        <p>
          Phemera isn’t directed to children under 16. If you’re below the age
          at which you can consent to online services where you live, use
          Phemera only with a parent’s or guardian’s permission. If we learn we
          hold data of a child under 13 without that permission, we delete it.
          Write to {email} if you think we do.
        </p>
      </DocSection>

      <DocSection id="security" title={title("security")}>
        <p>
          Content is end-to-end encrypted, connections use TLS, sign-in tokens
          and passwords are stored only as hashes, and access to our systems is
          limited to the controller. No system is perfectly secure. If a breach
          affects your data, we’ll notify you and the authorities as the law
          requires. The Security page explains our encryption in detail.
        </p>
      </DocSection>

      <DocSection id="changes" title={title("changes")}>
        <p>
          When this notice changes, we update the date at the top. If a change
          matters to how your data is used, we’ll tell account holders in the
          app or by email before it takes effect.
        </p>
      </DocSection>
    </DocPage>
  );
}
