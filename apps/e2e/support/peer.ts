import { createHash, randomUUID } from "node:crypto";

import { unwrapMasterKey } from "../../web/src/lib/device-crypto.ts";
import {
  openSecretV3,
  sealFileV3,
  sealTextV3,
} from "../../web/src/lib/secret-crypto.ts";
import { fromBase64, toBase64 } from "../../web/src/lib/secret-format.ts";
import type { BufferedV3Secret } from "../../web/src/lib/secret-format.ts";
import { pollUntil } from "./poll.ts";
import { backendUrl } from "./stack.config.ts";

export interface PeerInfo {
  id: string;
  display_name: string;
  public_key: string | null;
}

interface TransferJson {
  id: string;
  kind: "text" | "file";
  sender_id: string;
  recipient_id: string | null;
  body?: string;
  secret?: BufferedV3Secret;
  download?: { url: string };
}

export type Received =
  | { kind: "text"; body: string }
  | { kind: "file"; filename: string; text: string };

const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
const PEER_TIMEOUT_MS = 20_000;

export class RemotePeer {
  readonly network: string;
  readonly token: string;
  readonly id: string;
  readonly name: string;
  readonly #privateKey: CryptoKey;

  private constructor(
    network: string,
    session: { token: string; id: string; name: string },
    privateKey: CryptoKey
  ) {
    this.network = network;
    this.token = session.token;
    this.id = session.id;
    this.name = session.name;
    this.#privateKey = privateKey;
  }

  static async join(network: string, name: string): Promise<RemotePeer> {
    const keys = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
    const spki = await crypto.subtle.exportKey("spki", keys.publicKey);
    const created = await callApi<{ token: string; device: PeerInfo }>(
      network,
      "/api/v1/sessions",
      {
        body: {
          device_kind: "desktop",
          display_name: name,
          id: randomUUID(),
          public_key: toBase64(new Uint8Array(spki)),
        },
        method: "POST",
      }
    );
    return new RemotePeer(
      network,
      { id: created.device.id, name, token: created.token },
      keys.privateKey
    );
  }

  async peers(): Promise<PeerInfo[]> {
    const { peers } = await this.#call<{ peers: PeerInfo[] }>("/api/v1/peers");
    return peers;
  }

  async waitForPeer(name?: string): Promise<PeerInfo> {
    return await pollUntil(
      async () => {
        const peers = await this.peers();
        return peers.find(
          (peer) =>
            peer.public_key !== null &&
            (name === undefined || peer.display_name === name)
        );
      },
      {
        message: `No device named ${name ?? "(any)"} joined ${this.network}`,
        timeout: PEER_TIMEOUT_MS,
      }
    );
  }

  async sendText(recipient: PeerInfo, body: string): Promise<void> {
    const sealed = await sealTextV3(body, {
      recipientPublicKey: recipient.public_key ?? undefined,
    });
    await this.#call("/api/v1/transfers", {
      body: {
        body: toBase64(new Uint8Array(sealed.ciphertext)),
        kind: "text",
        recipient_id: recipient.id,
        secret: sealed.secret,
      },
      method: "POST",
    });
  }

  async sendFile(recipient: PeerInfo, file: File): Promise<void> {
    const sealed = await sealFileV3(file, {
      recipientPublicKey: recipient.public_key ?? undefined,
    });
    const ciphertext = new Uint8Array(sealed.ciphertext);
    const created = await this.#call<{
      transfer: { id: string };
      upload: { url: string; headers: Record<string, string> };
    }>("/api/v1/transfers", {
      body: {
        byte_size: ciphertext.byteLength,
        content_type: "application/octet-stream",
        filename: "secret.anyshare",
        kind: "file",
        recipient_id: recipient.id,
        secret: sealed.secret,
      },
      method: "POST",
    });
    const put = await fetch(new URL(created.upload.url, backendUrl), {
      body: ciphertext,
      headers: created.upload.headers,
      method: "PUT",
    });
    if (!put.ok) {
      throw new Error(`Upload failed (${put.status})`);
    }
    const plaintext = new Uint8Array(await file.arrayBuffer());
    const signals = {
      md5: createHash("md5").update(plaintext).digest("hex"),
      sha256: createHash("sha256").update(plaintext).digest("hex"),
    };
    await this.#call(`/api/v1/transfers/${created.transfer.id}/complete`, {
      body: { signals },
      method: "POST",
    });
  }

  async answerClaim(action: "accept" | "decline"): Promise<void> {
    const pending = await pollUntil(
      async () => {
        const { claims } = await this.#call<{
          claims: { id: string; status: string }[];
        }>("/api/v1/device_claims");
        return claims.find((claim) => claim.status === "pending");
      },
      {
        message: `No request to save ${this.name} arrived`,
        timeout: PEER_TIMEOUT_MS,
      }
    );
    await this.#call(`/api/v1/device_claims/${pending.id}`, {
      body: { action },
      method: "PATCH",
    });
  }

  async received(sender: PeerInfo): Promise<Received[]> {
    const { transfers } = await this.#call<{ transfers: TransferJson[] }>(
      `/api/v1/transfers?peer_id=${encodeURIComponent(sender.id)}`
    );
    const incoming = transfers.filter(
      (transfer) =>
        transfer.recipient_id === this.id && transfer.sender_id === sender.id
    );
    return await Promise.all(incoming.map((transfer) => this.#open(transfer)));
  }

  async receivedInGroup(name: string): Promise<Received[]> {
    const { groups } = await this.#call<{
      groups: { id: string; name: string }[];
    }>("/api/v1/groups");
    const group = groups.find((candidate) => candidate.name === name);
    if (!group) {
      return [];
    }
    const { transfers } = await this.#call<{ transfers: TransferJson[] }>(
      `/api/v1/groups/${group.id}/transfers`
    );
    const incoming = transfers.filter(
      (transfer) => transfer.recipient_id === this.id
    );
    return await Promise.all(incoming.map((transfer) => this.#open(transfer)));
  }

  async #open(transfer: TransferJson): Promise<Received> {
    if (!transfer.secret?.wrap) {
      throw new Error(`Transfer ${transfer.id} has no key for this device`);
    }
    const masterKey = await unwrapMasterKey(
      transfer.secret.wrap,
      this.#privateKey
    );
    const ciphertext =
      transfer.kind === "text"
        ? fromBase64(transfer.body ?? "").buffer
        : await this.#download(transfer);
    const opened = await openSecretV3(
      { ciphertext, secret: transfer.secret },
      masterKey,
      undefined,
      transfer.kind
    );
    if (opened.kind === "text") {
      return opened;
    }
    return {
      filename: opened.filename,
      kind: "file",
      text: new TextDecoder().decode(opened.bytes),
    };
  }

  async #download(transfer: TransferJson): Promise<ArrayBuffer> {
    const shown = await this.#call<{ download?: { url: string } }>(
      `/api/v1/transfers/${transfer.id}`
    );
    const url = transfer.download?.url ?? shown.download?.url;
    if (!url) {
      throw new Error(`Transfer ${transfer.id} has no download yet`);
    }
    const response = await fetch(new URL(url, backendUrl), {
      headers: { Authorization: `Bearer ${this.token}` },
    });
    if (!response.ok) {
      throw new Error(`Download failed (${response.status})`);
    }
    return await response.arrayBuffer();
  }

  async #call<T>(path: string, init: CallInit = {}): Promise<T> {
    return await callApi<T>(this.network, path, { ...init, token: this.token });
  }
}

interface CallInit {
  method?: string;
  body?: unknown;
  token?: string;
}

const callApi = async <T>(
  network: string,
  path: string,
  init: CallInit = {}
): Promise<T> => {
  const headers: Record<string, string> = { "cf-connecting-ip": network };
  if (init.token) {
    headers.Authorization = `Bearer ${init.token}`;
  }
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${backendUrl}${path}`, {
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers,
    method: init.method ?? "GET",
  });
  if (!response.ok) {
    throw new Error(
      `${init.method ?? "GET"} ${path} failed (${response.status}): ${await response.text()}`
    );
  }
  return response.status === 204
    ? (undefined as T)
    : ((await response.json()) as T);
};
