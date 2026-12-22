import { describe, expect, it } from "vitest";

import { unwrapMasterKey } from "#/lib/device-crypto.ts";
import { openSecretV3 } from "#/lib/secret-crypto.ts";
import type { BufferedV3Secret, KeyWrap } from "#/lib/secret-format.ts";
import { fromBase64 } from "#/lib/secret-format.ts";

import fixture from "./server-sealed.fixture.json" with { type: "json" };

const open = async (
  secret: unknown,
  ciphertext: string,
  kind: "text" | "file"
) => {
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    fromBase64(fixture.browser_private_key),
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"]
  );
  const sealed = secret as BufferedV3Secret & { wrap: KeyWrap };
  const masterKey = await unwrapMasterKey(sealed.wrap, privateKey);
  return await openSecretV3(
    { secret: sealed, ciphertext: fromBase64(ciphertext).buffer },
    masterKey,
    undefined,
    kind
  );
};

describe("transfers sealed by the backend", () => {
  it("opens a message", async () => {
    await expect(
      open(fixture.text.secret, fixture.text.body, "text")
    ).resolves.toStrictEqual({ kind: "text", body: fixture.text_plaintext });
  });

  it("opens a file with its name and type", async () => {
    const opened = await open(
      fixture.file.secret,
      fixture.file.ciphertext,
      "file"
    );
    const bytes = opened.kind === "file" ? opened.bytes : new ArrayBuffer(0);

    expect({ ...opened, bytes: new TextDecoder().decode(bytes) }).toStrictEqual(
      {
        kind: "file",
        filename: fixture.file_name,
        contentType: fixture.file_type,
        bytes: fixture.file_plaintext,
      }
    );
  });
});
