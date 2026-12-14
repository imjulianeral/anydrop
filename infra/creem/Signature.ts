const encoder = new TextEncoder();

const HEX_BYTE = 2;
const HEX_RADIX = 16;

const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(HEX_RADIX).padStart(HEX_BYTE, "0")
  ).join("");

export const sign = async (payload: string, secret: string) => {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"]
  );
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
};

export const verify = async (
  payload: string,
  signature: string,
  secret: string
) => {
  const expected = await sign(payload, secret);
  const given = signature.trim().toLowerCase();
  if (given.length !== expected.length) {
    return false;
  }
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    const want = expected.codePointAt(index) ?? 0;
    const got = given.codePointAt(index) ?? 0;
    // oxlint-disable-next-line no-bitwise -- Constant-time comparison needs bit operations, not an early-exit `===`.
    difference |= want ^ got;
  }
  return difference === 0;
};
