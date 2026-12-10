/**
 * Request-scoped catalog reads (React cache) to avoid duplicate Redis hits
 * within one RSC render (e.g. metadata + page body).
 */

import { cache } from "react";
import {
  getCatalogSpaceById as getCatalogSpaceByIdUncached,
  getPublicSpaceById as getPublicSpaceByIdUncached,
  listPublicSpaces as listPublicSpacesUncached,
} from "@/lib/admin-catalog";

export const getCatalogSpaceByIdCached = cache(getCatalogSpaceByIdUncached);

export const getPublicSpaceByIdCached = cache(getPublicSpaceByIdUncached);

export const listPublicSpacesCached = cache(listPublicSpacesUncached);
