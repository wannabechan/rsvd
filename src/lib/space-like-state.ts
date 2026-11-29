"use client";

import { useSyncExternalStore } from "react";
import type { SpaceItem } from "@/domain/space";

type SpaceLikePatch = Partial<SpaceItem>;

const listeners = new Set<() => void>();
const patches = new Map<string, SpaceLikePatch>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function snapshotVersion() {
  return Array.from(patches.entries());
}

function mergedSpace(space: SpaceItem): SpaceItem {
  const patch = patches.get(space.id);
  return patch ? { ...space, ...patch } : space;
}

export function usePatchedSpace(space: SpaceItem): SpaceItem {
  useSyncExternalStore(subscribe, snapshotVersion, snapshotVersion);
  return mergedSpace(space);
}

export function usePatchedSpaces(spaces: readonly SpaceItem[]): SpaceItem[] {
  useSyncExternalStore(subscribe, snapshotVersion, snapshotVersion);
  return spaces.map(mergedSpace);
}

export function patchSpaceLike(spaceId: string, patch: SpaceLikePatch): void {
  const current = patches.get(spaceId) ?? {};
  patches.set(spaceId, { ...current, ...patch });
  emit();
}

export function replaceSpaceLike(space: SpaceItem): void {
  patches.set(space.id, space);
  emit();
}
