import { pollUntil } from "./poll.ts";
import { backendUrl } from "./stack.config.ts";

interface Email {
  subject: string;
  text_body: string;
  to: string[];
}

const MAIL_TIMEOUT_MS = 15_000;
const LINK_PATTERN = /https?:\/\/\S+/u;

const emailsTo = async (address: string): Promise<Email[]> => {
  const response = await fetch(`${backendUrl}/dev/mailbox/json`);
  const { data } = (await response.json()) as { data: Email[] };
  return data.filter((email) =>
    email.to.some((to) => to.toLowerCase().includes(address.toLowerCase()))
  );
};

export const linkFromEmail = async (
  address: string,
  subject: RegExp
): Promise<URL> =>
  await pollUntil(
    async () => {
      const emails = await emailsTo(address);
      const email = emails.find((candidate) => subject.test(candidate.subject));
      const link = email?.text_body.match(LINK_PATTERN)?.[0];
      return link ? new URL(link) : undefined;
    },
    {
      message: `No email matching ${subject} reached ${address}`,
      timeout: MAIL_TIMEOUT_MS,
    }
  );

export const uniqueEmail = (label: string): string =>
  `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@e2e.test`;
