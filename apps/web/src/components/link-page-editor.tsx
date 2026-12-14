import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";

import { useAccountDevices } from "#/components/account-devices.tsx";
import { useAccountSession } from "#/components/account-session.tsx";
import { CustomDomainSettings } from "#/components/custom-domain-settings.tsx";
import { LinkPagePreview } from "#/components/link-page-preview.tsx";
import { AttachmentUpload } from "#/components/motion/attachment-upload.tsx";
import type { AttachmentUploadItem } from "#/components/motion/attachment-upload.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { StatefulButton } from "#/components/motion/button/stateful.tsx";
import { Input } from "#/components/motion/input.tsx";
import { Loader } from "#/components/motion/loader.tsx";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "#/components/motion/tabs.tsx";
import { ArrowLeft } from "#/components/rune-icons.tsx";
import {
  GooeyColorPicker,
  toHex,
} from "#/components/ui/gooey-color-picker.tsx";
import { attempt } from "#/lib/attempt.ts";
import { planHasTeams } from "#/lib/billing.ts";
import { island } from "#/lib/island.ts";
import {
  DEFAULT_LINK_TITLE,
  getLinkDesign,
  LINK_IMAGE_TYPES,
  LINK_SHADER_LABELS,
  LINK_SHADERS,
  removeLinkImage,
  resetLinkDesign,
  saveLinkDesign,
  uploadLinkImage,
} from "#/lib/link-design.ts";
import type {
  LinkBackground,
  LinkShader,
  LinkDesign,
  LinkDesignAccess,
  LinkDesignLimits,
  LinkDesignResponse,
  LinkImageSlot,
} from "#/lib/link-design.ts";
import { formatBytes } from "#/lib/media.ts";

type Draft = Pick<LinkDesign, "title" | "background" | "color">;

const draftOf = (design: LinkDesign): Draft => ({
  title: design.title,
  background: design.background,
  color: design.color,
});

const sameDraft = (a: Draft, b: Draft) =>
  (a.title?.trim() || null) === (b.title?.trim() || null) &&
  a.background === b.background &&
  a.color.toLowerCase() === b.color.toLowerCase();

export function LinkPageEditor({ onBack }: { onBack: () => void }) {
  const { session, openAccountMenu } = useAccountSession();
  const signedIn = Boolean(session?.user);

  return (
    <section aria-label="Link page design" className="flex flex-col gap-5">
      <button
        type="button"
        className="text-muted-foreground hover:text-foreground inline-flex w-fit cursor-pointer items-center gap-2 text-sm focus-visible:outline-2"
        onClick={onBack}
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Create a link
      </button>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium">Link page</h2>
        <p className="text-muted-foreground text-xs leading-relaxed">
          Choose the logo, title and background people see when they open your
          team’s links.
        </p>
      </div>
      {signedIn ? (
        <SignedInEditor />
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-sm">
            Sign in to see your team’s link page.
          </p>
          <Button
            size="sm"
            className="w-fit"
            onClick={() => openAccountMenu("signin")}
          >
            Sign in
          </Button>
        </div>
      )}
    </section>
  );
}

function SignedInEditor() {
  const { refresh } = useAccountSession();
  const { current } = useAccountDevices();
  const [saved, setSaved] = useState<LinkDesign | null>(null);
  const [access, setAccess] = useState<LinkDesignAccess | null>(null);
  const [limits, setLimits] = useState<LinkDesignLimits | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "reset" | LinkImageSlot | null>(
    null
  );
  const titleCountId = useId();

  const apply = (response: LinkDesignResponse, keepDraft: boolean) => {
    setSaved(response.design);
    setAccess(response.access);
    setLimits(response.limits);
    setDraft((previous) =>
      keepDraft && previous
        ? {
            ...previous,
            background:
              response.design.background === "image"
                ? "image"
                : previous.background,
          }
        : draftOf(response.design)
    );
  };

  useEffect(() => {
    let active = true;
    void attempt(
      async () => {
        const response = await getLinkDesign();
        if (active) {
          setSaved(response.design);
          setAccess(response.access);
          setLimits(response.limits);
          setDraft(draftOf(response.design));
        }
      },
      {
        onError: (caught) => {
          if (active) {
            setLoadError(
              caught instanceof Error
                ? caught.message
                : "Could not load your link page."
            );
          }
        },
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const csrf = async () => {
    const latest = await refresh();
    return latest.csrf_token;
  };

  const run = async (
    kind: NonNullable<typeof busy>,
    task: (csrfToken: string) => Promise<LinkDesignResponse>,
    failure: string,
    success?: string
  ) => {
    setBusy(kind);
    await attempt(
      async () => {
        const response = await task(await csrf());
        apply(response, kind === "logo" || kind === "background_image");
        if (success) {
          island.notice({ title: success, kind: "success" });
        }
      },
      {
        onError: (caught) => island.error(failure, caught),
        onSettled: () => setBusy(null),
      }
    );
  };

  if (loadError) {
    return (
      <p role="alert" className="text-destructive text-sm">
        {loadError}
      </p>
    );
  }
  if (!(saved && draft && limits && access)) {
    return <Loader label="Loading your link page" variant="dots" />;
  }
  if (access === "none") {
    return <NoTeam />;
  }

  const deviceHint =
    current !== null && current !== "mine" ? (
      <p className="bg-muted text-muted-foreground rounded-xl px-3 py-2 text-xs leading-relaxed">
        Links use your team’s design when they’re created on a device saved to a
        team member’s account. Save this device in Your devices to use it here.
      </p>
    ) : null;

  if (access === "member") {
    return (
      <div className="flex flex-col gap-5">
        <LinkPagePreview design={saved} />
        <p className="text-muted-foreground text-sm leading-relaxed">
          Your team’s links use this design. Only the team owner can change it.
        </p>
        {deviceHint}
        <Section title="Custom domain">
          <CustomDomainSettings />
        </Section>
      </div>
    );
  }

  const preview: LinkDesign = { ...saved, ...draft };
  const dirty = !sameDraft(draft, draftOf(saved));
  const missingImage =
    draft.background === "image" && saved.background_image_url === null;
  const disabled = busy !== null;

  const upload = (slot: LinkImageSlot, file: File) => {
    const max =
      slot === "logo"
        ? limits.max_logo_bytes
        : limits.max_background_image_bytes;
    if (file.size > max) {
      island.error(
        "That image is too large",
        new Error(`Choose an image up to ${formatBytes(max)}.`)
      );
      return;
    }
    void run(
      slot,
      (token) => uploadLinkImage(token, slot, file),
      "Could not upload the image"
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <LinkPagePreview design={preview} />

      {deviceHint}

      <Section title="Logo">
        <ImageUpload
          label="Logo"
          url={saved.logo_url}
          maxBytes={limits.max_logo_bytes}
          description={`PNG, JPEG, WebP or GIF, up to ${formatBytes(limits.max_logo_bytes)}. Replaces the Phemera logo.`}
          uploading={busy === "logo"}
          disabled={disabled}
          onUpload={(file) => upload("logo", file)}
          onRemove={() =>
            void run(
              "logo",
              (token) => removeLinkImage(token, "logo"),
              "Could not remove the logo"
            )
          }
        />
      </Section>

      <Section title="Title">
        <div className="flex flex-col gap-1.5">
          <Input
            label="Title"
            value={draft.title ?? ""}
            placeholder={DEFAULT_LINK_TITLE}
            maxLength={limits.max_title_length}
            disabled={disabled}
            autoComplete="off"
            aria-describedby={titleCountId}
            onChange={(title) => setDraft({ ...draft, title })}
          />
          <p
            id={titleCountId}
            className="text-muted-foreground self-end text-xs tabular-nums"
          >
            {(draft.title ?? "").length}/{limits.max_title_length}
            <span className="sr-only"> characters</span>
          </p>
        </div>
      </Section>

      <Section title="Background">
        <BackgroundSection
          background={draft.background}
          color={draft.color}
          imageUrl={saved.background_image_url}
          maxImageBytes={limits.max_background_image_bytes}
          uploading={busy === "background_image"}
          disabled={disabled}
          onBackgroundChange={(background) =>
            setDraft({ ...draft, background })
          }
          onColorChange={(color) => setDraft({ ...draft, color })}
          onUpload={(file) => upload("background_image", file)}
          onRemoveImage={() =>
            void run(
              "background_image",
              (token) => removeLinkImage(token, "background_image"),
              "Could not remove the background image"
            )
          }
        />
      </Section>

      <div className="flex items-center justify-between gap-3">
        <Button
          variant="ghost"
          disabled={disabled}
          onClick={() =>
            void run(
              "reset",
              resetLinkDesign,
              "Could not reset your link page",
              "Link page reset"
            )
          }
        >
          Reset to default
        </Button>
        <StatefulButton
          state={busy === "save" ? "loading" : "idle"}
          loadingText="Saving"
          disabled={disabled || !dirty || missingImage}
          onClick={() =>
            void run(
              "save",
              (token) =>
                saveLinkDesign(token, {
                  ...draft,
                  title: draft.title?.trim() || null,
                }),
              "Could not save your link page",
              "Link page saved"
            )
          }
        >
          Save
        </StatefulButton>
      </div>

      <Section title="Custom domain">
        <CustomDomainSettings />
      </Section>
    </div>
  );
}

function NoTeam() {
  const { session } = useAccountSession();
  const canCreate = planHasTeams(session?.user?.plan);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm leading-relaxed">
        Custom link pages are part of the Team and Multi Team plans.
      </p>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {canCreate
          ? "Create a team from the Team panel, then design the page every member’s links share."
          : "Until then your links keep the Phemera look."}
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-muted-foreground tracking-eyebrow text-xs uppercase">
        {title}
      </h3>
      {children}
    </div>
  );
}

function BackgroundSection({
  background,
  color,
  imageUrl,
  maxImageBytes,
  uploading,
  disabled,
  onBackgroundChange,
  onColorChange,
  onUpload,
  onRemoveImage,
}: {
  background: LinkBackground;
  color: string;
  imageUrl: string | null;
  maxImageBytes: number;
  uploading: boolean;
  disabled: boolean;
  onBackgroundChange: (background: LinkBackground) => void;
  onColorChange: (color: string) => void;
  onUpload: (file: File) => void;
  onRemoveImage: () => void;
}) {
  const [lastShader, setLastShader] = useState<LinkShader>(
    background === "image" ? "neuro-noise" : background
  );
  const shader = background === "image" ? lastShader : background;

  return (
    <Tabs
      variant="underline"
      value={background === "image" ? "image" : "shaders"}
      onValueChange={(tab) =>
        onBackgroundChange(tab === "image" ? "image" : lastShader)
      }
    >
      <TabsList className="flex w-full">
        <TabsTrigger value="image" className="flex-1 justify-center">
          Image
        </TabsTrigger>
        <TabsTrigger value="shaders" className="flex-1 justify-center">
          Shaders
        </TabsTrigger>
      </TabsList>
      <TabsContent value="image">
        <ImageUpload
          label="Background image"
          url={imageUrl}
          maxBytes={maxImageBytes}
          description={`PNG, JPEG, WebP or GIF, up to ${formatBytes(maxImageBytes)}. Wide images work best.`}
          uploading={uploading}
          disabled={disabled}
          onUpload={onUpload}
          onRemove={onRemoveImage}
        />
      </TabsContent>
      <TabsContent value="shaders" className="flex flex-col gap-4">
        <Tabs
          value={shader}
          onValueChange={(next) => {
            const picked = LINK_SHADERS.find((option) => option === next);
            if (picked) {
              setLastShader(picked);
              onBackgroundChange(picked);
            }
          }}
        >
          <TabsList>
            {LINK_SHADERS.map((option) => (
              <TabsTrigger key={option} value={option}>
                {LINK_SHADER_LABELS[option]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <ColorField
          value={color}
          disabled={disabled}
          onChange={onColorChange}
        />
      </TabsContent>
    </Tabs>
  );
}

function ColorField({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (color: string) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <GooeyColorPicker
        value={value}
        alpha={false}
        disabled={disabled}
        label="Accent color"
        onChange={(color) => onChange(toHex(color))}
      />
      <div className="flex flex-col items-center gap-0.5">
        <span className="text-sm">Accent color</span>
        <span className="text-muted-foreground flex items-center gap-1.5 font-mono text-xs uppercase">
          <span
            aria-hidden="true"
            className="ring-border size-2.5 rounded-full bg-(--accent-swatch) ring-1"
            // oxlint-disable-next-line shadcn/no-inline-styles -- The swatch shows the picked color.
            style={{ "--accent-swatch": value }}
          />
          {value}
        </span>
      </div>
    </div>
  );
}

function ImageUpload({
  label,
  url,
  maxBytes,
  description,
  uploading,
  disabled,
  onUpload,
  onRemove,
}: {
  label: string;
  url: string | null;
  maxBytes: number;
  description: string;
  uploading: boolean;
  disabled: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  const [pending, setPending] = useState<AttachmentUploadItem | null>(null);

  let items: AttachmentUploadItem[] = [];
  if (uploading && pending) {
    items = [{ ...pending, status: "uploading" }];
  } else if (url) {
    items = [
      { id: url, name: label, kind: "image", previewUrl: url, href: url },
    ];
  }

  return (
    <AttachmentUpload
      value={items}
      density="slim"
      accept={LINK_IMAGE_TYPES.join(",")}
      multiple={false}
      maxFiles={1}
      maxFileSize={maxBytes}
      disabled={disabled}
      title="Choose or drop an image"
      description={description}
      attachmentsLabel={label}
      onFilesAdded={(added, files) => {
        const [item] = added;
        const [file] = files;
        if (item && file) {
          setPending(item);
          onUpload(file);
        }
      }}
      onFilesRejected={(_files, reason) =>
        island.error(
          "Could not use that image",
          new Error(
            reason === "too-large"
              ? `Choose an image up to ${formatBytes(maxBytes)}.`
              : "Remove the current image first."
          )
        )
      }
      onRemove={onRemove}
    />
  );
}
