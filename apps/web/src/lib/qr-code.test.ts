import QRCode from "qrcode";
import { describe, expect, it } from "vitest";

import { QR_QUIET_ZONE, qrShape, qrSvgFile } from "./qr-code.ts";

const url = "https://phemera.link/s/ABC1234";
const runPattern = /M\d+ \d+h(?<width>\d+)v1h-\d+z/gu;

const darkCount = (text: string) =>
  QRCode.create(text, { errorCorrectionLevel: "M" }).modules.data.reduce(
    (sum, module) => sum + module,
    0
  );

describe(qrShape, () => {
  it("adds the quiet zone around the code", () => {
    const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });

    expect(qrShape(url).size).toBe(modules.size + QR_QUIET_ZONE * 2);
  });

  it("starts with the top-left finder pattern's first row", () => {
    expect(qrShape(url).path).toMatch(/^M2 2h7v1h-7z/u);
  });

  it("covers exactly the dark modules", () => {
    const covered = [...qrShape(url).path.matchAll(runPattern)].reduce(
      (sum, run) => sum + Number(run.groups?.width),
      0
    );

    expect(covered).toBe(darkCount(url));
  });

  it("is the same for the same URL and different for another", () => {
    expect(qrShape(url)).toStrictEqual(qrShape(url));
    expect(qrShape(`${url}X`).path).not.toBe(qrShape(url).path);
  });
});

describe(qrSvgFile, () => {
  it("draws Ink modules on a Paper square", () => {
    const shape = qrShape(url);
    const svg = qrSvgFile(shape);

    expect(svg).toContain(`viewBox="0 0 ${shape.size} ${shape.size}"`);
    expect(svg).toContain('fill="#fafafa"');
    expect(svg).toContain(`<path d="${shape.path}" fill="#0a0a0a"/>`);
  });
});
