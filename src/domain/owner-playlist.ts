/**
 * Owner music playlist URL parse / store fields.
 * Keep free of React/Next/DOM.
 */

export const OWNER_PLAYLIST_PROVIDERS = [
  "youtube",
  "spotify",
  "melon",
] as const;

export type OwnerPlaylistProvider = (typeof OWNER_PLAYLIST_PROVIDERS)[number];

export type OwnerPlaylistLink = {
  provider: OwnerPlaylistProvider;
  url: string;
};

export const OWNER_PLAYLIST_MODAL_BODY =
  "손님들과 공유하고 싶은 사장님의 뮤직 플레이리스트 링크를 저장해주세요. 유튜브, 스포티파이, 멜론 링크를 지원합니다.";
export const OWNER_PLAYLIST_URL_PLACEHOLDER = "플레이리스트 URL";
export const OWNER_PLAYLIST_SAVE_LABEL = "저장";
export const OWNER_PLAYLIST_CANCEL_LABEL = "취소";
export const OWNER_PLAYLIST_DELETE_LABEL = "삭제";
export const OWNER_PLAYLIST_MODAL_TITLE = "매장 플레이리스트가 있다면?";

export function isOwnerPlaylistProvider(
  value: unknown,
): value is OwnerPlaylistProvider {
  return (
    typeof value === "string" &&
    (OWNER_PLAYLIST_PROVIDERS as readonly string[]).includes(value)
  );
}

/** Empty / legacy → cleared playlist. */
export function normalizeOwnerPlaylistLink(value: unknown): OwnerPlaylistLink | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const row = value as { provider?: unknown; url?: unknown };
  if (!isOwnerPlaylistProvider(row.provider)) {
    return null;
  }
  const url = typeof row.url === "string" ? row.url.trim() : "";
  if (!url) {
    return null;
  }
  return { provider: row.provider, url };
}

function withHttps(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return "";
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^spotify:/i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function safeUrl(raw: string): URL | null {
  try {
    return new URL(withHttps(raw));
  } catch {
    return null;
  }
}

function hostOf(url: URL): string {
  return url.hostname.replace(/^www\./i, "").toLowerCase();
}

/** YouTube / YouTube Music playlist (`list=` required). */
function parseYoutubePlaylist(url: URL): OwnerPlaylistLink | null {
  const host = hostOf(url);
  const isYoutube =
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtu.be";
  if (!isYoutube) {
    return null;
  }
  const list = url.searchParams.get("list")?.trim() ?? "";
  if (!list || list.length < 10) {
    return null;
  }
  // Reject single-video watch without a real playlist id shape when path is /watch
  // — still allow if list= is present (common share form).
  if (host === "youtu.be" && !url.searchParams.has("list")) {
    return null;
  }
  const canonical = new URL(
    host === "music.youtube.com"
      ? "https://music.youtube.com/playlist"
      : "https://www.youtube.com/playlist",
  );
  canonical.searchParams.set("list", list);
  return { provider: "youtube", url: canonical.toString() };
}

/** Spotify playlist open URL or `spotify:playlist:` URI. */
function parseSpotifyPlaylist(raw: string, url: URL | null): OwnerPlaylistLink | null {
  const uriMatch = raw.trim().match(/^spotify:playlist:([a-zA-Z0-9]+)$/i);
  if (uriMatch) {
    const id = uriMatch[1];
    return {
      provider: "spotify",
      url: `https://open.spotify.com/playlist/${id}`,
    };
  }
  if (!url) {
    return null;
  }
  const host = hostOf(url);
  if (host !== "open.spotify.com" && host !== "spotify.com") {
    return null;
  }
  const match = url.pathname.match(/\/playlist\/([a-zA-Z0-9]+)/i);
  if (!match) {
    return null;
  }
  return {
    provider: "spotify",
    url: `https://open.spotify.com/playlist/${match[1]}`,
  };
}

/** Melon playlist pages that carry `plylstSeq`. */
function parseMelonPlaylist(url: URL): OwnerPlaylistLink | null {
  const host = hostOf(url);
  if (!host.endsWith("melon.com")) {
    return null;
  }
  const seq =
    url.searchParams.get("plylstSeq")?.trim() ||
    url.searchParams.get("plistSeq")?.trim() ||
    "";
  if (!/^\d{5,}$/.test(seq)) {
    return null;
  }
  const path = url.pathname.toLowerCase();
  const looksLikePlaylist =
    path.includes("playlist") ||
    path.includes("plylst") ||
    path.includes("mymusic");
  if (!looksLikePlaylist && !url.searchParams.has("plylstSeq")) {
    return null;
  }
  const canonical = new URL(
    "https://www.melon.com/mymusic/playlist/mymusicplaylistview_list.htm",
  );
  canonical.searchParams.set("plylstSeq", seq);
  return { provider: "melon", url: canonical.toString() };
}

/**
 * Classify + canonicalize a pasted playlist URL.
 * Returns null when the URL is not a supported playlist link.
 */
export function parseOwnerPlaylistUrl(raw: string): OwnerPlaylistLink | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const spotifyFromUri = parseSpotifyPlaylist(trimmed, null);
  if (spotifyFromUri) {
    return spotifyFromUri;
  }
  const url = safeUrl(trimmed);
  if (!url) {
    return null;
  }
  return (
    parseYoutubePlaylist(url) ||
    parseSpotifyPlaylist(trimmed, url) ||
    parseMelonPlaylist(url)
  );
}
