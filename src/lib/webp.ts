/**
 * Lightweight WebP container header check (`RIFF....WEBP`).
 * Shared across avatar and space-image upload routes.
 */

const WEBP_RIFF = [0x52, 0x49, 0x46, 0x46] as const;
const WEBP_MARKER = [0x57, 0x45, 0x42, 0x50] as const;

export function isWebpBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) {
    return false;
  }
  for (let i = 0; i < 4; i += 1) {
    if (bytes[i] !== WEBP_RIFF[i]) {
      return false;
    }
  }
  for (let i = 0; i < 4; i += 1) {
    if (bytes[8 + i] !== WEBP_MARKER[i]) {
      return false;
    }
  }
  return true;
}
