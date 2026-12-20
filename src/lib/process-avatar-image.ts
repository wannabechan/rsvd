/**
 * Server-side avatar prep: center square crop → max 800 → WebP.
 * Re-encodes even when the client already sent WebP so stored bytes are decoded.
 */

import sharp from "sharp";

const MAX_SIDE = 800;

export async function processAvatarImageToWebp(
  input: Buffer | Uint8Array,
): Promise<Uint8Array> {
  const image = sharp(Buffer.from(input), { failOn: "none" });
  const meta = await image.metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (width <= 0 || height <= 0) {
    throw new Error("invalid-image");
  }

  const side = Math.min(width, height);
  const left = Math.floor((width - side) / 2);
  const top = Math.floor((height - side) / 2);
  const out = Math.min(side, MAX_SIDE);

  const buffer = await image
    .extract({ left, top, width: side, height: side })
    .resize(out, out, { fit: "fill" })
    .webp({ quality: 90 })
    .toBuffer();
  return new Uint8Array(buffer);
}
