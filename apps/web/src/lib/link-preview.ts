import { LINK_SHADERS } from "#/lib/link-design.ts";
import type { LinkBackground, LinkDesign } from "#/lib/link-design.ts";

export const LINK_PREVIEW_PATH = "/link-preview";

export const LINK_PREVIEW_DESIGN = "phemera:link-preview-design";
export const LINK_PREVIEW_READY = "phemera:link-preview-ready";

const HEX_COLOR = /^#[\da-f]{6}$/iu;

const isBackground = (value: unknown): value is LinkBackground =>
  value === "image" || LINK_SHADERS.some((shader) => shader === value);

const readUrl = (value: unknown): string | null | undefined => {
  if (value === null) {
    return null;
  }
  return typeof value === "string" ? value : undefined;
};

export function readLinkPreviewDesign(data: unknown): LinkDesign | null {
  if (
    !(data && typeof data === "object") ||
    !("type" in data && data.type === LINK_PREVIEW_DESIGN) ||
    !("design" in data && data.design && typeof data.design === "object")
  ) {
    return null;
  }
  const { design } = data;
  const title = "title" in design ? design.title : undefined;
  const background = "background" in design ? design.background : undefined;
  const color = "color" in design ? design.color : undefined;
  const logoUrl = readUrl("logo_url" in design ? design.logo_url : undefined);
  const imageUrl = readUrl(
    "background_image_url" in design ? design.background_image_url : undefined
  );
  if (
    !(title === null || typeof title === "string") ||
    !isBackground(background) ||
    !(typeof color === "string" && HEX_COLOR.test(color)) ||
    logoUrl === undefined ||
    imageUrl === undefined
  ) {
    return null;
  }
  return {
    title,
    background,
    color,
    logo_url: logoUrl,
    background_image_url: imageUrl,
  };
}

export const isLinkPreviewReady = (data: unknown): boolean =>
  Boolean(
    data &&
    typeof data === "object" &&
    "type" in data &&
    data.type === LINK_PREVIEW_READY
  );
