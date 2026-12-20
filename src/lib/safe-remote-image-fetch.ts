/**
 * Fetch a remote image for one-shot catalog migration.
 * Blocks non-HTTPS, private/link-local targets, redirects, and oversized bodies.
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_REMOTE_IMAGE_BYTES = 8_000_000;
const FETCH_TIMEOUT_MS = 8_000;

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }
  let value = 0;
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) {
      return null;
    }
    value = (value << 8) + n;
  }
  return value >>> 0;
}

function isPrivateOrLocalIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const n = ipv4ToInt(ip);
    if (n == null) {
      return true;
    }
    const octet1 = n >>> 24;
    const octet2 = (n >>> 16) & 255;
    return (
      octet1 === 0 ||
      octet1 === 10 ||
      octet1 === 127 ||
      (octet1 === 169 && octet2 === 254) ||
      (octet1 === 172 && octet2 >= 16 && octet2 <= 31) ||
      (octet1 === 192 && octet2 === 168) ||
      (octet1 === 100 && octet2 >= 64 && octet2 <= 127)
    );
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    return (
      normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80") ||
      normalized.startsWith("::ffff:")
    );
  }
  return true;
}

async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("image-fetch-invalid-url");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("image-fetch-https-only");
  }
  if (parsed.username || parsed.password) {
    throw new Error("image-fetch-invalid-url");
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new Error("image-fetch-blocked-host");
  }
  if (isIP(hostname) && isPrivateOrLocalIp(hostname)) {
    throw new Error("image-fetch-blocked-host");
  }
  const resolved = await lookup(hostname, { all: true });
  if (resolved.length === 0) {
    throw new Error("image-fetch-blocked-host");
  }
  for (const row of resolved) {
    if (isPrivateOrLocalIp(row.address)) {
      throw new Error("image-fetch-blocked-host");
    }
  }
  return parsed;
}

export async function fetchRemoteImageBytes(url: string): Promise<Uint8Array> {
  const parsed = await assertPublicHttpsUrl(url);
  const response = await fetch(parsed, {
    headers: { Accept: "image/*" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`image-fetch-failed:${response.status}`);
  }
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader) {
    const length = Number(lengthHeader);
    if (Number.isFinite(length) && length > MAX_REMOTE_IMAGE_BYTES) {
      throw new Error("image-fetch-too-large");
    }
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_REMOTE_IMAGE_BYTES) {
    throw new Error("image-fetch-too-large");
  }
  return bytes;
}
