# RSVD Architecture

## Product direction

1. **Web first** — ship and validate the product on the mobile web (Next.js).
2. **App Store / Play after 1차 검증** — wrap or reuse the same product surface for iOS/Android.

Preferred near-term native path: **Capacitor (or equivalent) WebView shell** around the production web app / static export, sharing deep-link paths with the website. A full React Native rewrite is deferred unless native modules force it.

## Layering

| Layer | Path | Rules |
| --- | --- | --- |
| Domain | `src/domain/` | Types + pure helpers + product copy. No React, Next, or DOM. |
| Data | `src/data/` | Sample/API adapters. Import domain types; swap to real API later. |
| Lib | `src/lib/` | Routes, platform detection, shared non-UI utilities. |
| UI | `src/components/` | Web (and later native-webview) presentation. |
| App router | `src/app/` | Next.js routes only — keep thin. |

## Auth on web (Vercel)

- Login codes: Gmail API + signed OTP cookie — [GMAIL_API_SETUP.md](./GMAIL_API_SETUP.md)
- Phone verification: NHN Cloud SMS + signed OTP cookie — [NHN_SMS_SETUP.md](./NHN_SMS_SETUP.md)
- Password hashes: Upstash Redis on Vercel — [VERCEL_AUTH_STORE.md](./VERCEL_AUTH_STORE.md)
- Signed HttpOnly cookie `rsvd_session` (HMAC via dedicated `AUTH_SECRET`) is the auth identity for owner/admin and profile mutation APIs; browser `localStorage` only caches the AuthUser for UI paint.
- Prefer setting `AUTH_SECRET` (do not rely on `GOOGLE_CLIENT_SECRET` for cookie signing). Login/phone OTP cookies cap failed attempts before burn.
- `ADMIN_EMAIL` logins get `role: admin` and can open desktop `/admin` (프로필 → *관리자모드).

## Deep links

Use `src/lib/routes.ts` for all in-app paths (`/home`, `/space/:id`, `/profile/chat`, …). The same paths should become Universal Links / App Links when native shells ship. Space public ids are opaque 12-character codes (`createSpaceId` in `src/domain/space.ts`), not name slugs. Legacy `/space` (list) and `/profile/symbol` redirect to `/home` and `/profile/chat`.

## Do / Don't (mobile readiness)

- **Do** put business rules and system message copy in `src/domain/`.
- **Do** navigate via `routes.*` helpers.
- **Do** keep the mobile shell (`max-w-[480px]`, `dvh`) touch-first.
- **Don't** bury product rules inside JSX (like-count minimum, chat copy, etc.).
- **Don't** introduce web-only APIs inside `src/domain/`.
- **Don't** invent a monorepo/RN app until 1차 웹 검증 is done — structure for sharing first.

## Color / semantics

- Colors: `docs/RSVD_COLOR_SYSTEM.md` and `.cursor/rules/rsvd-color-system.mdc`
- Likes vs reservers: `.cursor/rules/rsvd-domain-semantics.mdc`
- Guest↔space 단골지수: `docs/LOYALTY_INDEX.md` (`src/domain/loyalty-index.ts`)
