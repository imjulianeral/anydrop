import { Link } from "@tanstack/react-router";

import {
  DocContents,
  DocFacts,
  DocPage,
  DocSection,
} from "#/components/doc-page.tsx";
import {
  CONTROLLER,
  MERCHANT_OF_RECORD,
  PRIVACY_EMAIL,
  TERMS_UPDATED,
} from "#/lib/legal.ts";

const SECTIONS = [
  { id: "agreement", title: "These terms" },
  { id: "summary", title: "The short version" },
  { id: "eligibility", title: "Who can use Phemera" },
  { id: "service", title: "What Phemera does" },
  { id: "accounts", title: "Accounts and devices" },
  { id: "content", title: "What you share" },
  { id: "rules", title: "What’s not allowed" },
  { id: "enforcement", title: "Safety checks and enforcement" },
  { id: "plans", title: "Plans and payment" },
  { id: "teams", title: "Teams, domains and link pages" },
  { id: "assistants", title: "AI assistants and the API" },
  { id: "ours", title: "Phemera’s software and name" },
  { id: "ending", title: "Ending your use" },
  { id: "warranty", title: "No guarantees" },
  { id: "liability", title: "Limits on liability" },
  { id: "law", title: "Law and disputes" },
  { id: "changes", title: "Changes to these terms" },
  { id: "general", title: "Other terms" },
  { id: "contact", title: "Contact" },
] as const;

const title = (id: (typeof SECTIONS)[number]["id"]) =>
  SECTIONS.find((section) => section.id === id)?.title ?? id;

const linkClassName = "text-foreground underline";

const email = (
  <a className={linkClassName} href={`mailto:${PRIVACY_EMAIL}`}>
    {PRIVACY_EMAIL}
  </a>
);

const pricing = (
  <Link className={linkClassName} to="/pricing">
    Pricing page
  </Link>
);

const buyerTerms = (
  <a
    className={linkClassName}
    href={MERCHANT_OF_RECORD.buyerTerms}
    rel="noopener"
    target="_blank"
  >
    Buyer Terms
  </a>
);

const updated = new Date(`${TERMS_UPDATED}T00:00:00Z`).toLocaleDateString(
  "en-US",
  { day: "numeric", month: "long", timeZone: "UTC", year: "numeric" }
);

export function TermsPage() {
  return (
    <DocPage
      title="Terms of service"
      lead="The rules for using Phemera: what you can expect from us, what we expect from you, and how paid plans work."
      alternate={{ label: "Leer en español", lang: "es", to: "/es/terminos" }}
    >
      <p className="text-muted-foreground text-sm">
        Last updated {updated}. These terms cover phemera.link, team link
        domains that point to Phemera, the Phemera API and its MCP server.
      </p>

      <DocContents label="Contents" sections={[...SECTIONS]} />

      <DocSection id="agreement" title={title("agreement")}>
        <p>
          These terms are an agreement between you and {CONTROLLER.name}, the
          individual who runs Phemera (“we”). Phemera operates remotely and is
          established in Mexico. By using Phemera you agree to these terms. If
          you don’t agree, please don’t use it.
        </p>
        <p>
          The{" "}
          <Link className={linkClassName} to="/privacy">
            privacy notice
          </Link>{" "}
          explains what personal data we handle and your rights over it. If you
          live in Mexico, the Spanish version of these terms is the one that
          applies to you; everywhere else it is this one.
        </p>
      </DocSection>

      <DocSection id="summary" title={title("summary")}>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Sharing with nearby devices is free and needs no account. Paid plans
            add links, saved devices, bigger files and teams.
          </li>
          <li>
            What you share stays yours. It is encrypted in your browser, we
            can’t read it, and it expires: after 24 hours on the free plan and 7
            days at most on paid plans. Keep your own copy.
          </li>
          <li>
            Don’t use Phemera for malware, phishing, illegal content or anything
            you have no right to share.
          </li>
          <li>
            Paid plans are sold by Creem, our merchant of record. They renew
            until you cancel, and when you cancel in Plan & billing the plan
            stays until the end of the period you paid for.
          </li>
          <li>
            Phemera comes as it is, and our liability to you is limited as
            described below.
          </li>
        </ul>
      </DocSection>

      <DocSection id="eligibility" title={title("eligibility")}>
        <p>
          You can use Phemera if you can enter into a binding agreement where
          you live. If you’re younger than that, use it only with the permission
          of a parent or guardian, who agrees to these terms for you. Phemera
          isn’t directed to children under 16. To buy a paid plan you must be 18
          or the age of majority where you live.
        </p>
        <p>
          If you use Phemera for a company or another organization, you confirm
          that you’re allowed to accept these terms for it, and “you” means that
          organization too. You may not use Phemera where the law forbids it,
          including sanctions that apply to us or to our payment and hosting
          providers, or after we have closed your access for breaking these
          terms.
        </p>
      </DocSection>

      <DocSection id="service" title={title("service")}>
        <p>
          Phemera sends messages and files between devices and through links,
          and shortens web addresses. The {pricing} lists what each plan
          includes and its limits.
        </p>
        <p>
          Phemera is for sending, not for storing. Everything you share expires,
          and once it expires it is deleted and nobody can bring it back, us
          included. The key to an item lives in its link or on the receiving
          device. If you lose the link, we can’t recover what it held. Don’t
          rely on Phemera as your only copy of anything.
        </p>
        <p>
          We keep improving Phemera, so features can change, and we don’t
          promise that it will always be available. If we remove a feature from
          a paid plan you’re on, we’ll tell you at least 30 days ahead, and you
          can cancel and get back what you paid for the time you haven’t used.
        </p>
      </DocSection>

      <DocSection id="accounts" title={title("accounts")}>
        <p>
          Sharing nearby needs no account. If you create one, give accurate
          details, keep your password, passkeys and signed-in devices to
          yourself, and tell us at {email} if you think someone else got in. You
          are responsible for what happens through your account and your
          devices. An account is for one person; teams have a seat for each
          member.
        </p>
        <p>
          You can delete your account at any time under Sign-in &amp; security.
          Deleting it ends your subscription and removes your team if you own
          one. Devices that aren’t saved to an account are deleted after 90 days
          without use.
        </p>
      </DocSection>

      <DocSection id="content" title={title("content")}>
        <p>
          What you send through Phemera belongs to you or to whoever owned it
          before. We claim no rights over it. You give us only the permission we
          need to run the service: to store your encrypted messages and files,
          deliver them to the devices and links you choose, and delete them when
          they expire.
        </p>
        <p>
          A few things reach us in a form we can read, because the feature needs
          it: the web addresses you shorten, the names of your devices, groups
          and team, the design of your link page with any logo or image you
          upload, and anything sent to or from a device you connect to an AI
          assistant. You allow us to store these, show them to the people you
          share with, and process them to make the feature work.
        </p>
        <p>
          You are responsible for what you share and for having the right to
          share it. Anyone who has a link can open what it holds, so send links
          only to people you trust, and add a password to a short link when it
          matters.
        </p>
      </DocSection>

      <DocSection id="rules" title={title("rules")}>
        <p>Don’t use Phemera to send, store or link to:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Malware, or anything else made to damage devices, steal data or get
            into systems without permission.
          </li>
          <li>
            Phishing, scams, or links that mislead people about where they lead
            or who is behind them.
          </li>
          <li>
            Sexual content involving minors, or intimate images shared without
            the consent of the people in them.
          </li>
          <li>
            Threats, harassment, calls to violence, or content that is illegal
            where you or your recipients are.
          </li>
          <li>
            Material that infringes someone’s copyright, trademark, privacy or
            other rights.
          </li>
          <li>Spam or other bulk messages nobody asked for.</li>
        </ul>
        <p>And don’t:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            Get around plan limits, the free plan’s daily allowance or a block
            we applied, for example with extra accounts or networks.
          </li>
          <li>
            Attack, probe or overload Phemera, guess link codes, or try to reach
            items, devices or accounts that aren’t yours.
          </li>
          <li>
            Automate Phemera other than through the API and MCP server as we
            document them, or resell access to it without our agreement.
          </li>
          <li>
            Connect a domain you don’t control, or design a link page that
            passes itself off as another person or brand.
          </li>
        </ul>
      </DocSection>

      <DocSection id="enforcement" title={title("enforcement")}>
        <p>
          Messages and files are end-to-end encrypted, so we can’t look inside
          them. What we can do is:
        </p>
        <DocFacts
          items={[
            {
              detail:
                "Before a file is encrypted, your browser computes fingerprints of it, and we compare them with public lists of known malware. A match blocks the upload automatically.",
              term: "Check uploads",
            },
            {
              detail:
                "We check the addresses you shorten with Google Web Risk, and refuse the ones it flags as dangerous.",
              term: "Check short links",
            },
            {
              detail: (
                <>
                  Write to {email} with the link and what is wrong with it. For
                  a copyright complaint, include the work that was copied, the
                  link, your contact details, and a statement that you own the
                  rights or act for the owner. We read every report.
                </>
              ),
              term: "Act on reports",
            },
          ]}
        />
        <p>
          If something breaks these terms or the law, or puts other people at
          risk, we may block an upload, disable a link, remove a link page or
          domain, limit a device, or suspend or close an account. We close the
          accounts of people who infringe repeatedly. When we can reach you,
          we’ll tell you what we did and why, unless the law forbids it or
          telling you would cause harm.
        </p>
        <p>
          If you think we got it wrong, including an upload blocked
          automatically, write to {email} and a person will review it. We report
          content to the authorities when the law requires it.
        </p>
      </DocSection>

      <DocSection id="plans" title={title("plans")}>
        <p>
          The {pricing} shows each plan’s price and limits. Prices are in US
          dollars, before tax.
        </p>
        <p>
          Paid plans are sold by {MERCHANT_OF_RECORD.name} (
          {MERCHANT_OF_RECORD.entity}, {MERCHANT_OF_RECORD.country}), our
          merchant of record. That makes Creem the seller in your purchase: it
          charges you, adds any sales tax or VAT that applies where you live,
          and sends your receipt and invoice. The charge appears on your
          statement as {MERCHANT_OF_RECORD.statement}. Creem’s {buyerTerms} also
          apply to the purchase. These terms still cover Phemera itself and what
          your plan includes, and we remain responsible for providing it.
        </p>
        <DocFacts
          items={[
            {
              detail:
                "A paid plan is a subscription, billed in advance each month or each year. It renews automatically at the price then in force until you cancel.",
              term: "Renewal",
            },
            {
              detail:
                "You can cancel at any time under Plan & billing. Your plan stays until the end of the period you paid for, nothing more is charged, and then your account moves to the free plan. Cancelling in Creem’s customer portal instead ends the plan at once, without a refund for the rest of the period.",
              term: "Cancelling",
            },
            {
              detail:
                "A change of plan applies at once. The difference in price for the rest of the period is charged then, or refunded to your payment method if the new plan costs less. Before moving to a smaller plan, your team’s members and domains have to fit it. Extra domains on Multi Team are a subscription of their own, billed per domain on the plan’s period; they follow the plan’s billing period and end when you leave Multi Team.",
              term: "Changing plans",
            },
            {
              detail:
                "If a payment fails, Creem tries to collect it again and your plan stays meanwhile. If it keeps failing, your account moves to the free plan.",
              term: "Failed payments",
            },
            {
              detail:
                "Sharing keeps working, and what you already shared stays until it expires. Link pages, team invitations and custom domains stop, and domains beyond the new plan’s allowance are removed.",
              term: "Moving to the free plan",
            },
            {
              detail: (
                <>
                  We don’t refund time you haven’t used, and deleting your
                  account ends the subscription at once without a refund. The
                  exceptions are the cases these terms name and any right the
                  law gives you. Where consumer law lets you withdraw from a
                  purchase made online, for example within 14 days in the
                  European Economic Area and the United Kingdom, or five
                  business days in Mexico, write to {email} within that time and
                  we’ll have Creem refund the payment. As the seller, Creem
                  issues refunds and handles chargebacks; you can also reach it
                  through the link in your receipt.
                </>
              ),
              term: "Refunds",
            },
            {
              detail:
                "If we raise the price of your plan, we’ll tell you at least 30 days before the renewal it first applies to, so you can cancel beforehand.",
              term: "Price changes",
            },
          ]}
        />
      </DocSection>

      <DocSection id="teams" title={title("teams")}>
        <p>
          A team’s owner chooses and pays for its plan, invites and removes
          members, and is responsible for how the team uses Phemera. Members
          work under the owner’s plan and share its storage. The owner can
          remove a member at any time, and deleting the owner’s account removes
          the team with its domains and design.
        </p>
        <p>
          Connect only domains you own or control, and use only logos and images
          you have the right to use on a link page. A domain stops working when
          the team’s plan no longer includes it.
        </p>
      </DocSection>

      <DocSection id="assistants" title={title("assistants")}>
        <p>
          You can connect an AI assistant to Phemera through our MCP server. The
          assistant’s device gets an encryption key that our server holds, so
          our server can read what is sent to or from that device, and it passes
          that content to the assistant you connected. Devices in a browser are
          not affected.
        </p>
        <p>
          You choose the assistant, and its provider’s terms decide what it does
          with what it receives. You are responsible for what it sends or
          creates on your behalf. Use the API and the MCP server as we document
          them and within their limits; we may change them as Phemera changes.
        </p>
      </DocSection>

      <DocSection id="ours" title={title("ours")}>
        <p>
          Phemera’s software, name, logo and design belong to us or to those who
          license them to us. While you follow these terms, you may use Phemera
          for yourself or your organization. That right is personal and can’t be
          passed on. Please don’t use the name or logo in a way that suggests we
          endorse you.
        </p>
        <p>
          If you send us ideas or feedback, we may use them without owing you
          anything.
        </p>
      </DocSection>

      <DocSection id="ending" title={title("ending")}>
        <p>
          You can stop using Phemera at any time, and delete your account
          whenever you like. We may suspend or end your access if you break
          these terms, if the law requires it, or if we stop offering Phemera.
        </p>
        <p>
          If we close Phemera, or end a paid plan when you haven’t broken these
          terms, we’ll give you notice where we can and refund what you paid for
          the time you haven’t used. If we end your access because you broke
          these terms, there is no refund, unless the law says otherwise.
        </p>
        <p>
          The parts of these terms that are meant to outlast your use still
          apply afterwards: your responsibility for what you shared, the limits
          on liability, and the section on law and disputes.
        </p>
      </DocSection>

      <DocSection id="warranty" title={title("warranty")}>
        <p>
          We work to keep Phemera running and safe, but we provide it as it is
          and as available. As far as the law allows, we make no promises beyond
          these terms: not that Phemera will be uninterrupted or free of errors,
          not that every item will arrive or last until it expires, and not that
          it is fit for a particular purpose.
        </p>
        <p>
          Consumer law may give you guarantees that can’t be set aside. Nothing
          in these terms takes those away.
        </p>
      </DocSection>

      <DocSection id="liability" title={title("liability")}>
        <p>
          As far as the law allows, we aren’t liable for indirect or
          consequential losses, for lost profits, business or data, or for what
          people send, receive or do through Phemera. For everything else, our
          total liability to you is limited to what you paid us in the 12 months
          before the claim arose, or 50 US dollars if that is more.
        </p>
        <p>
          These limits don’t apply to fraud or deliberate harm, to gross
          negligence, to death or injury we cause, or to anything else the law
          doesn’t let us limit.
        </p>
        <p>
          If you use Phemera for a business and someone brings a claim against
          us because of what you shared or because you broke these terms, you’ll
          cover our reasonable costs of dealing with it.
        </p>
      </DocSection>

      <DocSection id="law" title={title("law")}>
        <p>
          If something goes wrong, write to {email} first; most problems are
          quicker to fix that way. These terms are governed by the laws of
          Mexico, and disputes go to the competent courts of Mexico.
        </p>
        <p>
          If you’re a consumer, you keep the protection of the mandatory laws of
          the country where you live, and you can bring a claim in its courts
          where those laws say so. In Mexico you can also turn to the
          Procuraduría Federal del Consumidor (Profeco).
        </p>
      </DocSection>

      <DocSection id="changes" title={title("changes")}>
        <p>
          When these terms change, we update the date at the top. If a change
          takes something away from you or adds an obligation, we’ll tell
          account holders in the app or by email at least 30 days before it
          applies. Using Phemera after that date means you accept the new terms.
          If you don’t, stop using Phemera and cancel your plan before then.
        </p>
      </DocSection>

      <DocSection id="general" title={title("general")}>
        <p>
          These terms, with the {pricing} for the plan you choose, are the whole
          agreement between us about Phemera. If a court finds part of them
          unenforceable, the rest still applies. If we don’t act on a breach
          right away, we haven’t given up the right to act later.
        </p>
        <p>
          You can’t transfer this agreement to someone else without our consent.
          We can transfer it to a new owner of Phemera, who would be bound by
          these terms.
        </p>
      </DocSection>

      <DocSection id="contact" title={title("contact")}>
        <p>
          For questions about these terms, a report, or a request for review,
          write to {email}.
        </p>
      </DocSection>
    </DocPage>
  );
}
