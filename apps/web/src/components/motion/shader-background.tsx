"use client";
// beui.dev/components/motion/shader-background

import {
  ColorPanels,
  Dithering,
  DotGrid,
  DotOrbit,
  GodRays,
  GrainGradient,
  Metaballs,
  MeshGradient,
  NeuroNoise,
  PerlinNoise,
  PulsingBorder,
  SimplexNoise,
  SmokeRing,
  Spiral,
  StaticMeshGradient,
  StaticRadialGradient,
  Swirl,
  Voronoi,
  Warp,
  Water,
  Waves,
} from "@paper-design/shaders-react";
import type {
  ColorPanelsProps,
  DitheringProps,
  DotGridProps,
  DotOrbitProps,
  GodRaysProps,
  GrainGradientProps,
  MetaballsProps,
  MeshGradientProps,
  NeuroNoiseProps,
  PerlinNoiseProps,
  PulsingBorderProps,
  SimplexNoiseProps,
  SmokeRingProps,
  SpiralProps,
  StaticMeshGradientProps,
  StaticRadialGradientProps,
  SwirlProps,
  VoronoiProps,
  WarpProps,
  WaterProps,
  WavesProps,
} from "@paper-design/shaders-react";
import { useReducedMotion } from "motion/react";
import type { ComponentType } from "react";

import { cn } from "#/lib/utils.ts";

interface ShaderVariantProps {
  "mesh-gradient": MeshGradientProps;
  "grain-gradient": GrainGradientProps;
  "dot-grid": DotGridProps;
  "dot-orbit": DotOrbitProps;
  warp: WarpProps;
  waves: WavesProps;
  water: WaterProps;
  voronoi: VoronoiProps;
  swirl: SwirlProps;
  "smoke-ring": SmokeRingProps;
  "static-radial-gradient": StaticRadialGradientProps;
  "neuro-noise": NeuroNoiseProps;
  metaballs: MetaballsProps;
  "god-rays": GodRaysProps;
  spiral: SpiralProps;
  dithering: DitheringProps;
  "pulsing-border": PulsingBorderProps;
  "color-panels": ColorPanelsProps;
  "static-mesh-gradient": StaticMeshGradientProps;
  "simplex-noise": SimplexNoiseProps;
  "perlin-noise": PerlinNoiseProps;
}

export type ShaderBackgroundVariant = keyof ShaderVariantProps;

export type ShaderBackgroundProps = {
  [K in ShaderBackgroundVariant]: { variant: K } & ShaderVariantProps[K];
}[ShaderBackgroundVariant];

const VARIANT_COMPONENTS: {
  [K in ShaderBackgroundVariant]: ComponentType<ShaderVariantProps[K]>;
} = {
  "mesh-gradient": MeshGradient,
  "grain-gradient": GrainGradient,
  "dot-grid": DotGrid,
  "dot-orbit": DotOrbit,
  warp: Warp,
  waves: Waves,
  water: Water,
  voronoi: Voronoi,
  swirl: Swirl,
  "smoke-ring": SmokeRing,
  "static-radial-gradient": StaticRadialGradient,
  "neuro-noise": NeuroNoise,
  metaballs: Metaballs,
  "god-rays": GodRays,
  spiral: Spiral,
  dithering: Dithering,
  "pulsing-border": PulsingBorder,
  "color-panels": ColorPanels,
  "static-mesh-gradient": StaticMeshGradient,
  "simplex-noise": SimplexNoise,
  "perlin-noise": PerlinNoise,
};

export const SHADER_BACKGROUND_VARIANTS = Object.keys(
  VARIANT_COMPONENTS
) as ShaderBackgroundVariant[];

/**
 * Variants with no `speed` param: static patterns that never animate, and that
 * would pass an unknown `speed` through to their DOM node.
 */
const STATIC_VARIANTS = new Set<ShaderBackgroundVariant>(["dot-grid", "waves"]);

/**
 * Reduced motion freezes every animating variant at speed 0, whether or not
 * the caller passed `speed`: the shaders animate by default when it is left
 * out. A speed of 0 stops the shader's render loop entirely.
 *
 * The library renders at twice the screen's pixel ratio by default, which
 * quadruples the work on ordinary screens for no visible gain on these soft
 * patterns. This renders at the screen's own ratio unless told otherwise;
 * pass `maxPixelCount` to cap large surfaces further.
 */
export function ShaderBackground({
  variant,
  className,
  ...rest
}: ShaderBackgroundProps) {
  const reducedMotion = useReducedMotion();
  const Shader = VARIANT_COMPONENTS[variant] as ComponentType<
    Record<string, unknown>
  >;
  const props = rest as Record<string, unknown>;
  const speedProps =
    reducedMotion && !STATIC_VARIANTS.has(variant) ? { speed: 0 } : {};

  return (
    <Shader
      minPixelRatio={1}
      {...props}
      {...speedProps}
      className={cn("h-full w-full", className)}
    />
  );
}
