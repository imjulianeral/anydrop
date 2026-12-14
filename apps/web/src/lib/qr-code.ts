import QRCode from "qrcode";

export const QR_QUIET_ZONE = 2;

export interface QrShape {
  size: number;
  path: string;
}

export const qrShape = (text: string): QrShape => {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const count = modules.size;
  const parts: string[] = [];

  for (let row = 0; row < count; row += 1) {
    let start = -1;
    for (let column = 0; column <= count; column += 1) {
      const dark = column < count && modules.get(row, column) === 1;
      if (dark && start < 0) {
        start = column;
      } else if (!dark && start >= 0) {
        const x = start + QR_QUIET_ZONE;
        const y = row + QR_QUIET_ZONE;
        parts.push(`M${x} ${y}h${column - start}v1h${start - column}z`);
        start = -1;
      }
    }
  }

  return { size: count + QR_QUIET_ZONE * 2, path: parts.join("") };
};

export const QR_INK = "#0a0a0a";
export const QR_PAPER = "#fafafa";

export const qrSvgFile = ({ size, path }: QrShape): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${QR_PAPER}"/><path d="${path}" fill="${QR_INK}"/></svg>`;

export const qrPngBlob = async (
  shape: QrShape,
  pixels = 1024
): Promise<Blob> => {
  const canvas = document.createElement("canvas");
  canvas.width = pixels;
  canvas.height = pixels;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("This browser can't draw images.");
  }
  const scale = pixels / shape.size;
  context.fillStyle = QR_PAPER;
  context.fillRect(0, 0, pixels, pixels);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.fillStyle = QR_INK;
  // oxlint-disable-next-line unicorn/no-array-fill-with-reference-type -- Canvas fill, not Array#fill.
  context.fill(new Path2D(shape.path));

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
  if (!blob) {
    throw new Error("Could not create the image.");
  }
  return blob;
};
