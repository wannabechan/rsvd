/**
 * Redis store for platform-wide RSV Club integration on/off.
 */

import {
  createDefaultRsvClubIntegrationSettings,
  parseRsvClubIntegrationSettings,
  type RsvClubIntegrationSettings,
} from "@/domain/rsvclub-integration";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const SETTINGS_KEY = "rsvd:platform:rsvclub-integration:v1";

export function isRsvClubIntegrationStoreConfigured(): boolean {
  return isRedisConfigured();
}

export async function getRsvClubIntegrationSettings(): Promise<RsvClubIntegrationSettings> {
  if (!isRedisConfigured()) {
    return createDefaultRsvClubIntegrationSettings();
  }
  const raw = await getRedis().get<unknown>(SETTINGS_KEY);
  return parseRsvClubIntegrationSettings(raw);
}

/** Gate for future RSV Club API calls — false when off or store unavailable. */
export async function isRsvClubIntegrationEnabled(): Promise<boolean> {
  if (!isRedisConfigured()) {
    return false;
  }
  const settings = await getRsvClubIntegrationSettings();
  return settings.enabled === true;
}

export async function setRsvClubIntegrationEnabled(
  enabled: boolean,
): Promise<RsvClubIntegrationSettings> {
  const next: RsvClubIntegrationSettings = {
    enabled: Boolean(enabled),
    updatedAt: new Date().toISOString(),
  };
  if (!isRedisConfigured()) {
    return next;
  }
  await getRedis().set(SETTINGS_KEY, next);
  return next;
}
