/**
 * Brand image paths served from /public.
 * Prefer the closest size when picking a favicon / PWA / apple-touch icon.
 */

export const brandLogos = {
  main: "/img/rsvd_logo_main.png",
  symbol: "/img/rsvd_logo_symbol.png",
  /** Link-preview / Open Graph share thumbnail. */
  thumbnail: "/img/rsvd_logo_thumbnail.png",
  /** Reservation-chat system speaker (rsvd.). */
  symbolProfile: "/img/rsvd_logo_symbol_profile.png",
  symbolCalendar: "/img/rsvd_logo_symbol_calendar.png",
  /**
   * Calendar glyph for CSS masks / white overlays: light clock-hand fills
   * punched to transparent so hands stay visible on on-brand fills.
   */
  symbolCalendarMask: "/img/rsvd_logo_symbol_calendar_mask.png",
  symbolSetting: "/img/rsvd_logo_symbol_setting.png",
  /** 설정 하위 1번째: 프로필 설정(정보). */
  symbolInfo: "/img/rsvd_logo_symbol_info.png",
  /** 설정 하위 2번째: 북마크. */
  symbolBookmark: "/img/rsvd_logo_symbol_bookmark.png",
  symbolAdmin: "/img/rsvd_logo_symbol_admin.png",
  symbolManager: "/img/rsvd_logo_symbol_manager.png",
  symbolStore: "/img/rsvd_logo_symbol_store.png",
  symbolLock: "/img/rsvd_logo_symbol_lock.png",
  symbolEdit: "/img/rsvd_logo_symbol_edit.png",
  symbolOpen: "/img/rsvd_logo_symbol_open.png",
  /** Filename keeps the source typo (`exceptiion`). */
  symbolException: "/img/rsvd_logo_symbol_exceptiion.png",
  /** Owner comanager + staff cowork header symbol. */
  symbolCowork: "/img/rsvd_logo_symbol_cowork.png",
  /** Community header / feature symbol. */
  symbolCommunity: "/img/rsvd_logo_symbol_community.png",
  /** Payment / billing feature symbol. */
  symbolPayment: "/img/rsvd_logo_symbol_payment.png",
  /** Filename keeps the source typo (`playllist`). Owner-home playlist action. */
  symbolPlaylist: "/img/rsvd_logo_symbol_playllist.png",
  /** Playlist provider badges (CSS-mask ready, brand silhouette). */
  logoYoutube: "/img/rsvd_logo_youtube.png",
  logoMelon: "/img/rsvd_logo_melon.png",
  logoSpotify: "/img/rsvd_logo_spotify.png",
} as const;

export const brandFavicons = {
  32: "/img/rsvd_logo_fav_32.png",
  180: "/img/rsvd_logo_fav_180.png",
  192: "/img/rsvd_logo_fav_192.png",
  512: "/img/rsvd_logo_fav_512.png",
} as const;

/** PWA app icon & splash logo sizes derived from rsvd_logo_symbol_profile.png. */
export const brandPwaIcons = {
  180: "/img/rsvd_pwa_icon_180.png",
  192: "/img/rsvd_pwa_icon_192.png",
  512: "/img/rsvd_pwa_icon_512.png",
} as const;

export type BrandFaviconSize = keyof typeof brandFavicons;
