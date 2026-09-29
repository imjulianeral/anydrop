import type { ShaderBackgroundProps } from "#/components/motion/shader-background.tsx";
import { authRequest, authUpload } from "#/lib/auth.ts";

export const LINK_SHADERS = [
  "neuro-noise",
  "mesh-gradient",
  "grain-gradient",
  "warp",
  "waves",
  "dot-orbit",
] as const;

export type LinkShader = (typeof LINK_SHADERS)[number];
export type LinkBackground = LinkShader | "image";
export type LinkImageSlot = "logo" | "background_image";

/** How a team's short link pages look. One per team. */
export interface LinkDesign {
  title: string | null;
  background: LinkBackground;
  /** Accent color as `#rrggbb`. */
  color: string;
  logo_url: string | null;
  background_image_url: string | null;
}

export interface LinkDesignLimits {
  max_title_length: number;
  max_logo_bytes: number;
  max_background_image_bytes: number;
}

/**
 * The design belongs to the team: its owner edits it, members only see it,
 * and accounts without a team keep the default look.
 */
export type LinkDesignAccess = "owner" | "member" | "none";

export interface LinkDesignResponse {
  design: LinkDesign;
  access: LinkDesignAccess;
  limits: LinkDesignLimits;
}

export const DEFAULT_LINK_DESIGN: LinkDesign = {
  title: null,
  background: "neuro-noise",
  color: "#47a6ff",
  logo_url: null,
  background_image_url: null,
};

export const DEFAULT_LINK_TITLE = "Made to be shared.";

export const LINK_SHADER_LABELS: Record<LinkShader, string> = {
  "neuro-noise": "Neural",
  "mesh-gradient": "Mesh",
  "grain-gradient": "Grain",
  warp: "Warp",
  waves: "Waves",
  "dot-orbit": "Orbit",
};

/** The formats the server accepts; it checks the bytes, not this list. */
export const LINK_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

export const getLinkDesign = () =>
  authRequest<LinkDesignResponse>("link_design");

export const saveLinkDesign = (
  csrfToken: string,
  design: Pick<LinkDesign, "title" | "background" | "color">
) => authRequest<LinkDesignResponse>("link_design", csrfToken, design, "PUT");

export const resetLinkDesign = (csrfToken: string) =>
  authRequest<LinkDesignResponse>(
    "link_design",
    csrfToken,
    undefined,
    "DELETE"
  );

export const uploadLinkImage = (
  csrfToken: string,
  slot: LinkImageSlot,
  file: Blob
) => authUpload<LinkDesignResponse>(`link_design/${slot}`, csrfToken, file);

export const removeLinkImage = (csrfToken: string, slot: LinkImageSlot) =>
  authRequest<LinkDesignResponse>(
    `link_design/${slot}`,
    csrfToken,
    undefined,
    "DELETE"
  );

/**
 * Shader props for a design: the page's own light or dark base with the
 * accent color worked into each pattern.
 */
export function linkShaderProps(
  shader: LinkShader,
  color: string,
  isLight: boolean
): ShaderBackgroundProps {
  const back = isLight ? "#ffffff" : "#0a0a0a";
  const front = isLight ? "#0a0a0a" : "#ffffff";
  switch (shader) {
    case "mesh-gradient": {
      return {
        variant: shader,
        colors: [color, back, color, front],
        speed: 0.3,
      };
    }
    case "grain-gradient": {
      return {
        variant: shader,
        colorBack: back,
        colors: [color, front],
        speed: 0.4,
      };
    }
    case "warp": {
      return { variant: shader, colors: [back, color, front], speed: 0.3 };
    }
    case "waves": {
      return { variant: shader, colorBack: back, colorFront: color };
    }
    case "dot-orbit": {
      return {
        variant: shader,
        colorBack: back,
        colors: [color, front],
        speed: 0.4,
      };
    }
    default: {
      return {
        variant: "neuro-noise",
        colorBack: back,
        colorFront: front,
        colorMid: color,
        speed: 0.4,
      };
    }
  }
}
