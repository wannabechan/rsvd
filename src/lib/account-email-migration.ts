/**
 * One-shot idempotent account email migration:
 * `rsvmbs002@gmail.com` → `support@reservemembers.com`.
 *
 * Moves all email-keyed Redis entries, backfills all embedded references,
 * revokes pre-migration sessions for the old email, and leaves the old email
 * completely unregistered.
 */

import { getRedis, isRedisConfigured } from "@/lib/redis";

const OLD_EMAIL = "rsvmbs002@gmail.com";
const NEW_EMAIL = "support@reservemembers.com";
const OLD_EMAIL_ENC = encodeURIComponent(OLD_EMAIL);
const NEW_EMAIL_ENC = encodeURIComponent(NEW_EMAIL);

const DONE_KEY = "rsvd:migration:email:rsvmbs002-to-support-reservemembers:v1";
const LOCK_KEY = "rsvd:migration:email:rsvmbs002-to-support-reservemembers:lock";

export const SESSION_REVOKED_BEFORE_PREFIX = "rsvd:session:revoked-before:";
const SESSION_REVOKE_TTL_SECONDS = 31 * 24 * 60 * 60;

const OLD_RE = new RegExp(escapeRegExp(OLD_EMAIL), "gi");
const OLD_ENC_RE = new RegExp(escapeRegExp(OLD_EMAIL_ENC), "gi");

let migrationSettledThisBoot = false;
let inFlightPromise: Promise<void> | null = null;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceInString(input: string): { value: string; changed: boolean } {
  const next = input
    .replace(OLD_RE, NEW_EMAIL)
    .replace(OLD_ENC_RE, NEW_EMAIL_ENC);
  return { value: next, changed: next !== input };
}

function replaceDeep(input: unknown): { value: unknown; changed: boolean } {
  if (typeof input === "string") {
    return replaceInString(input);
  }
  if (Array.isArray(input)) {
    let changed = false;
    const next = input.map((item) => {
      const res = replaceDeep(item);
      if (res.changed) changed = true;
      return res.value;
    });
    return { value: changed ? next : input, changed };
  }
  if (input && typeof input === "object") {
    let changed = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      const kRes = replaceInString(k);
      const vRes = replaceDeep(v);
      if (kRes.changed || vRes.changed) changed = true;
      out[kRes.value] = vRes.value;
    }
    return { value: changed ? out : input, changed };
  }
  return { value: input, changed: false };
}

function dedupeCatalogUsers(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const row of value) {
    const email =
      row && typeof row === "object" && typeof (row as { email?: unknown }).email === "string"
        ? (row as { email: string }).email.trim().toLowerCase()
        : "";
    if (email) {
      if (seen.has(email)) continue;
      seen.add(email);
    }
    out.push(row);
  }
  return out;
}

function dedupeCatalogSpaces(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((space) => {
    if (!space || typeof space !== "object") return space;
    const s = { ...(space as Record<string, unknown>) };
    if (Array.isArray(s.regularUserIds)) {
      s.regularUserIds = [...new Set(s.regularUserIds)];
    }
    if (Array.isArray(s.formerRegularMembers)) {
      s.formerRegularMembers = [...new Set(s.formerRegularMembers)];
    }
    if (Array.isArray(s.regularMembers)) {
      const seen = new Set<string>();
      s.regularMembers = s.regularMembers.filter((m) => {
        const uid =
          m && typeof m === "object" && typeof (m as { userId?: unknown }).userId === "string"
            ? (m as { userId: string }).userId
            : "";
        if (!uid) return true;
        if (seen.has(uid)) return false;
        seen.add(uid);
        return true;
      });
    }
    return s;
  });
}

function containsOldEmail(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes(OLD_EMAIL) || lower.includes(OLD_EMAIL_ENC.toLowerCase())
  );
}

async function runMigrationInternal(): Promise<void> {
  if (!isRedisConfigured()) {
    return;
  }
  const redis = getRedis();

  const alreadyDone = await redis.get(DONE_KEY);
  if (alreadyDone) {
    migrationSettledThisBoot = true;
    return;
  }

  // Acquire short lock so concurrent cold-start requests never race.
  const locked = await redis.set(LOCK_KEY, new Date().toISOString(), {
    nx: true,
    ex: 60,
  });
  if (!locked) {
    return;
  }

  try {
    // Re-check marker after acquiring lock.
    if (await redis.get(DONE_KEY)) {
      migrationSettledThisBoot = true;
      return;
    }

    // Safety guard: do not overwrite if target email already has credentials/profile.
    const [existingNewPassword, existingNewProfile] = await redis.mget(
      `rsvd:user:password:${NEW_EMAIL}`,
      `rsvd:user:profile:${NEW_EMAIL}`,
    );
    if (existingNewPassword || existingNewProfile) {
      console.warn(
        `[rsvd] Account email migration skipped: ${NEW_EMAIL} already exists.`,
      );
      await redis.set(DONE_KEY, {
        completedAt: new Date().toISOString(),
        skipped: "target_already_exists",
      });
      migrationSettledThisBoot = true;
      return;
    }

    const keys = await redis.keys("*");
    const renamedKeys: Array<{ from: string; to: string }> = [];
    const updatedValueKeys: string[] = [];
    const deletedTransientKeys: string[] = [];

    for (const key of keys) {
      if (
        key === DONE_KEY ||
        key === LOCK_KEY ||
        key.startsWith(SESSION_REVOKED_BEFORE_PREFIX) ||
        key.startsWith("rsvd:space-image:")
      ) {
        continue;
      }

      const keyHasOld = containsOldEmail(key);

      // Delete transient rate-limit / OTP keys for the old email.
      if (
        keyHasOld &&
        (key.startsWith("rsvd:otp-attempts:") ||
          key.startsWith("rsvd:profit:suggest-rl:"))
      ) {
        await redis.del(key);
        deletedTransientKeys.push(key);
        continue;
      }

      // Avatar keys store binary/base64 image payloads: rename key only, skip value scan.
      if (key.startsWith("rsvd:user:avatar:")) {
        if (keyHasOld) {
          const val = await redis.get(key);
          const ttl = await redis.ttl(key);
          const targetKey = replaceInString(key).value;
          if (val !== null && val !== undefined) {
            if (ttl > 0) {
              await redis.set(targetKey, val, { ex: ttl });
            } else {
              await redis.set(targetKey, val);
            }
          }
          await redis.del(key);
          renamedKeys.push({ from: key, to: targetKey });
        }
        continue;
      }

      const keyType = await redis.type(key);
      const ttl = await redis.ttl(key);
      const targetKey = keyHasOld ? replaceInString(key).value : key;

      if (keyType === "string") {
        const val = await redis.get(key);
        if (val === null || val === undefined) {
          if (keyHasOld) await redis.del(key);
          continue;
        }
        const replaced = replaceDeep(val);
        let nextVal = replaced.value;
        if (targetKey === "rsvd:catalog:users" && replaced.changed) {
          nextVal = dedupeCatalogUsers(nextVal);
        } else if (targetKey === "rsvd:catalog:spaces" && replaced.changed) {
          nextVal = dedupeCatalogSpaces(nextVal);
        }

        if (keyHasOld || replaced.changed) {
          if (ttl > 0) {
            await redis.set(targetKey, nextVal, { ex: ttl });
          } else {
            await redis.set(targetKey, nextVal);
          }
          if (keyHasOld && targetKey !== key) {
            await redis.del(key);
            renamedKeys.push({ from: key, to: targetKey });
          } else {
            updatedValueKeys.push(key);
          }
        }
      } else if (keyType === "set") {
        const members = await redis.smembers<string[]>(key);
        let changed = false;
        const nextMembers = members.map((m) => {
          const res = replaceInString(String(m));
          if (res.changed) changed = true;
          return res.value;
        });
        if (keyHasOld || changed) {
          const unique = [...new Set(nextMembers)];
          if (targetKey !== key) {
            await redis.del(targetKey);
          } else {
            await redis.del(key);
          }
          if (unique.length > 0) {
            await redis.sadd(targetKey, ...(unique as [string, ...string[]]));
            if (ttl > 0) await redis.expire(targetKey, ttl);
          }
          if (keyHasOld && targetKey !== key) {
            await redis.del(key);
            renamedKeys.push({ from: key, to: targetKey });
          } else {
            updatedValueKeys.push(key);
          }
        }
      } else if (keyType === "hash") {
        const hash = await redis.hgetall<Record<string, unknown>>(key);
        if (!hash) continue;
        const replaced = replaceDeep(hash);
        if (keyHasOld || replaced.changed) {
          const nextHash = replaced.value as Record<string, unknown>;
          await redis.del(targetKey);
          if (Object.keys(nextHash).length > 0) {
            await redis.hset(targetKey, nextHash);
            if (ttl > 0) await redis.expire(targetKey, ttl);
          }
          if (keyHasOld && targetKey !== key) {
            await redis.del(key);
            renamedKeys.push({ from: key, to: targetKey });
          } else {
            updatedValueKeys.push(key);
          }
        }
      } else if (keyType === "list") {
        const items = await redis.lrange(key, 0, -1);
        const replaced = replaceDeep(items);
        if (keyHasOld || replaced.changed) {
          const nextItems = replaced.value as unknown[];
          await redis.del(targetKey);
          if (nextItems.length > 0) {
            await redis.rpush(targetKey, ...nextItems);
            if (ttl > 0) await redis.expire(targetKey, ttl);
          }
          if (keyHasOld && targetKey !== key) {
            await redis.del(key);
            renamedKeys.push({ from: key, to: targetKey });
          } else {
            updatedValueKeys.push(key);
          }
        }
      } else if (keyType === "zset") {
        const raw = await redis.zrange(key, 0, -1, { withScores: true });
        let changed = false;
        const pairs: Array<{ score: number; member: string }> = [];
        for (let i = 0; i < raw.length; i += 2) {
          const res = replaceInString(String(raw[i]));
          if (res.changed) changed = true;
          pairs.push({ member: res.value, score: Number(raw[i + 1]) || 0 });
        }
        if (keyHasOld || changed) {
          await redis.del(targetKey);
          for (const pair of pairs) {
            await redis.zadd(targetKey, pair);
          }
          if (ttl > 0) await redis.expire(targetKey, ttl);
          if (keyHasOld && targetKey !== key) {
            await redis.del(key);
            renamedKeys.push({ from: key, to: targetKey });
          } else {
            updatedValueKeys.push(key);
          }
        }
      }
    }

    // Revoke any pre-migration session cookies for the old email.
    await redis.set(
      `${SESSION_REVOKED_BEFORE_PREFIX}${OLD_EMAIL}`,
      String(Date.now()),
      { ex: SESSION_REVOKE_TTL_SECONDS },
    );

    const summary = {
      completedAt: new Date().toISOString(),
      oldEmail: OLD_EMAIL,
      newEmail: NEW_EMAIL,
      renamedKeysCount: renamedKeys.length,
      renamedKeys,
      updatedValueKeysCount: updatedValueKeys.length,
      updatedValueKeys,
      deletedTransientKeysCount: deletedTransientKeys.length,
    };

    await redis.set(DONE_KEY, summary);
    migrationSettledThisBoot = true;
    console.info("[rsvd] Account email migration completed:", JSON.stringify(summary));
  } finally {
    await redis.del(LOCK_KEY).catch(() => {});
  }
}

export async function ensureAccountEmailMigration(): Promise<void> {
  if (migrationSettledThisBoot || !isRedisConfigured()) {
    return;
  }
  if (!inFlightPromise) {
    inFlightPromise = runMigrationInternal()
      .catch((error) => {
        console.error("[rsvd] Account email migration failed:", error);
      })
      .finally(() => {
        inFlightPromise = null;
      });
  }
  await inFlightPromise;
}

/**
 * Returns the epoch ms before which sessions for `email` are revoked, or null.
 */
export async function getSessionRevokedBeforeMs(
  email: string,
): Promise<number | null> {
  if (!isRedisConfigured()) {
    return null;
  }
  const raw = await getRedis().get<string | number>(
    `${SESSION_REVOKED_BEFORE_PREFIX}${email.trim().toLowerCase()}`,
  );
  if (raw === null || raw === undefined) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
