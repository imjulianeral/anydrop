import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";

import { websiteDomain } from "./domain.ts";

export const mailDomain = `mail.${websiteDomain}`;

export const mailSender = `no-reply@${mailDomain}`;

export const Email = Cloudflare.Email.SendEmail("Email", {
  allowedSenderAddresses: [mailSender],
});

export const MailSecret = Config.Redacted("MAIL_SECRET");

export const privacyAddress = `privacy@${websiteDomain}`;

export const PrivacyMail = Effect.gen(function* () {
  const inbox = yield* Config.String("PRIVACY_INBOX");
  yield* Cloudflare.Email.Routing("MailRouting", { zone: websiteDomain });
  yield* Cloudflare.Email.Address("PrivacyInbox", { email: inbox });
  yield* Cloudflare.Email.Rule("PrivacyForward", {
    actions: [{ type: "forward", value: [inbox] }],
    matchers: [{ field: "to", type: "literal", value: privacyAddress }],
    name: "Privacy requests",
    zone: websiteDomain,
  });
});
