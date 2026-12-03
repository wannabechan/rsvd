/**
 * Auto-register (like) an owner's new store for users who already like one of
 * that owner's stores and kept 「자동 등록」 on.
 */

import { listOwnerRegularEmails } from "@/lib/admin-catalog";
import { filterAutoLikeNewStoresEnabled } from "@/lib/user-store";

/** Emails to seed as 단골 on a store the owner is about to create. */
export async function resolveAutoLikerEmailsForNewStore(
  ownerEmail: string,
): Promise<string[]> {
  try {
    const candidates = await listOwnerRegularEmails(ownerEmail);
    if (candidates.length === 0) {
      return [];
    }
    return await filterAutoLikeNewStoresEnabled(candidates);
  } catch (error) {
    // Auto-register is best-effort; never block creating the store.
    console.error("auto-like new store resolve failed", error);
    return [];
  }
}
