import { ShaderBackground } from "#/components/motion/shader-background.tsx";
import { deviceShader } from "#/lib/device-shader.ts";

const ORB_MAX_PIXELS = 480 * 480;

function stillFrame(id: string) {
  let hash = 7;
  for (const character of id) {
    hash = (hash * 33 + (character.codePointAt(0) ?? 0)) % 100_000;
  }
  return hash * 10;
}

export function DeviceOrbShader({
  id,
  active = false,
}: {
  id: string;
  active?: boolean;
}) {
  const variant = deviceShader(id);
  const animated = variant !== "dot-grid";

  return (
    <ShaderBackground
      variant={variant}
      maxPixelCount={ORB_MAX_PIXELS}
      {...(animated ? { frame: stillFrame(id), speed: active ? 0.3 : 0 } : {})}
    />
  );
}
