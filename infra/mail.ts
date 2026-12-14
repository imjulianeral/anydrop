import type * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import { mailSender } from "./email.ts";

export const MAIL_PATH = "/internal/mail";

export const isMailPath = (url: string) =>
  new URL(url, "http://mail.invalid").pathname === MAIL_PATH;

class OutgoingMail extends Schema.Class<OutgoingMail>("OutgoingMail")({
  to: Schema.NonEmptyArray(Schema.String),
  subject: Schema.NonEmptyString,
  text: Schema.optional(Schema.String),
  html: Schema.optional(Schema.String),
  reply_to: Schema.optional(Schema.String),
}) {}

const encoder = new TextEncoder();

const sameSecret = (given: string, expected: string) => {
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
};

const reply = (status: number, error?: string) =>
  HttpServerResponse.jsonUnsafe(error ? { error } : { ok: true }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });

export const sendMail = (
  email: Cloudflare.Email.SendClient,
  secret: Redacted.Redacted<string>
) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    if (request.method !== "POST") {
      return reply(405, "method not allowed");
    }
    const token = (request.headers.authorization ?? "").replace(
      /^Bearer /u,
      ""
    );
    if (!sameSecret(token, Redacted.value(secret))) {
      return reply(401, "unauthorized");
    }

    const message = yield* HttpServerRequest.schemaBodyJson(OutgoingMail);
    yield* email.send({
      from: { email: mailSender, name: "Phemera" },
      to: [...message.to],
      subject: message.subject,
      ...(message.text === undefined ? {} : { text: message.text }),
      ...(message.html === undefined ? {} : { html: message.html }),
      ...(message.reply_to === undefined ? {} : { replyTo: message.reply_to }),
    });
    return reply(202);
  }).pipe(
    Effect.catchTag("SchemaError", () =>
      Effect.succeed(reply(400, "invalid message"))
    ),
    Effect.catchTag("SendEmailError", (failure) =>
      Effect.succeed(reply(502, failure.message))
    )
  );
