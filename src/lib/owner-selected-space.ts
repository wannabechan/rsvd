"use client";

import { createSessionSelectedSpaceStore } from "@/lib/session-selected-space-store";

const ownerSelectedSpace = createSessionSelectedSpaceStore(
  "rsvd:owner:selected-space-id",
);

export const getOwnerSelectedSpaceId = ownerSelectedSpace.get;
export const setOwnerSelectedSpaceId = ownerSelectedSpace.set;
export const clearOwnerSelectedSpaceId = ownerSelectedSpace.clear;
