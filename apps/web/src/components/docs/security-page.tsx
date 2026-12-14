import { DocPage, DocSection } from "#/components/doc-page.tsx";

export function SecurityPage() {
  return (
    <DocPage
      title="Security is not a mode."
      lead="Phemera encrypts every message and file in the browser before upload. The server stores ciphertext."
    >
      <DocSection title="Your files are end-to-end encrypted.">
        <p>
          Messages and files up to 100 MiB use AES-256-GCM. Larger files use
          libsodium secretstream (XChaCha20-Poly1305). Encryption is always on.
          A password is not a second lock on a message or file.
        </p>
        <p>
          Encryption adds no separate file-size cap. Large files still use
          Cloudflare R2 multipart uploads, signed URLs, and object lifecycle.
          The ciphertext must fit the existing storage limits.
        </p>
      </DocSection>
      <DocSection title="Keys stay off the server.">
        <p>
          Public drop links have the form{" "}
          <code className="break-all">{"{origin}/s/{code}#{key}"}</code>. The
          part after # stays in your browser; it is not sent to the server. For
          nearby sharing, the key is wrapped to the recipient device’s P-256
          public key. We cannot decrypt your messages or files.
        </p>
        <p>
          The one exception is an AI assistant connected through the MCP server.
          Its device&apos;s private key is held by the server, so the server
          encrypts what the assistant sends and decrypts what it receives, and
          sees that content in plain text. Nothing changes for transfers between
          your other devices. Only send an assistant device what you would share
          with the assistant.
        </p>
        <p>
          URL shortener destinations remain visible to the server so it can
          redirect visitors. A short link can require a password first. The
          server stores a verifier, not the password, and does not reveal the
          destination until the password is correct.
        </p>
      </DocSection>
      <DocSection title="No ads. No trackers.">
        <p>The app does not load ad or analytics scripts.</p>
        <p>
          When someone opens a short link, the sender&apos;s dashboard counts it
          by country (from Cloudflare), device type, operating system, the site
          that linked to it, any utm_source or utm_campaign tag, and the hour.
          Only daily totals are stored: never IP addresses, browser user agents,
          or full referring URLs. Link previews and bots are counted separately.
        </p>
        <p>
          To count unique visitors, the server hashes the visitor&apos;s IP
          address and user agent with a random salt that changes every day. The
          day&apos;s hashes and salt are deleted when it ends, so a visitor
          can&apos;t be followed from one day to the next.
        </p>
      </DocSection>
      <DocSection title="TLS.">
        <p>
          Your browser connects to the API over TLS in production. Object
          storage sees only ciphertext for new message and file transfers.
        </p>
      </DocSection>
      <DocSection title="What we can still see.">
        <p>
          Sizes, kinds, device ids, timestamps, expiration, the link-open totals
          described above, and the public algorithm profile (kdf/cipher). Not
          plaintext, and not the fragment key. A short-link password is checked
          by the server and is not stored.
        </p>
      </DocSection>
      <DocSection title="Limits.">
        <p>
          Anyone with a full link, including the part after #, can decrypt a
          message or file. Share that link only with the recipient. Older items
          may still ask for a password that was set before this change.
        </p>
        <p>
          A compromised browser, extension, or this site’s JavaScript can read
          your keys. Expiration does not revoke copies already saved.
        </p>
      </DocSection>
    </DocPage>
  );
}
