"use client";

import { createSessionSelectedSpaceStore } from "@/lib/session-selected-space-store";

const profitSelectedSpace = createSessionSelectedSpaceStore(
  "rsvd:profit:selected-space-id",
);

export const getProfitSelectedSpaceId = profitSelectedSpace.get;
export const setProfitSelectedSpaceId = profitSelectedSpace.set;
export const clearProfitSelectedSpaceId = profitSelectedSpace.clear;
