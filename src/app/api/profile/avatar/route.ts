import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail } from "@/domain/auth";
import { processAvatarImageToWebp } from "@/lib/process-avatar-image";
import { requireSessionUser } from "@/lib/session";
import {
  buildAuthUser,
  clearAvatar,
  getAvatarWebpBytes,
  isUserStoreConfigured,
  saveAvatarWebp,
} from "@/lib/user-store";
import { isWebpBytes } from "@/lib/webp";

const MAX_AVATAR_BYTES = 600_000;

/** Public avatar bytes for list/detail stacks (no PII beyond image). */
export async function GET(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return new NextResponse(null, { status: 404 });
    }

    const email = normalizeEmail(
      new URL(request.url).searchParams.get("e") ?? "",
    );
    if (!isValidEmail(email)) {
      return new NextResponse(null, { status: 400 });
    }

    const bytes = await getAvatarWebpBytes(email);
    if (!bytes) {
      return new NextResponse(null, { status: 404 });
    }

    return new NextResponse(
      new Blob([Buffer.from(bytes)], { type: "image/webp" }),
      {
        status: 200,
        headers: {
          "Content-Type": "image/webp",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      },
    );
  } catch (error) {
    console.error("avatar GET failed", error);
    return new NextResponse(null, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "프로필 저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    const form = await request.formData();
    const file = form.get("avatar");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "이미지 파일이 필요합니다." },
        { status: 400 },
      );
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { ok: false, error: "이미지 용량이 너무 큽니다. 다시 시도해 주세요." },
        { status: 400 },
      );
    }
    if (!isWebpBytes(buffer)) {
      return NextResponse.json(
        { ok: false, error: "WebP 이미지만 저장할 수 있습니다." },
        { status: 400 },
      );
    }

    let webp: Uint8Array;
    try {
      webp = await processAvatarImageToWebp(buffer);
    } catch {
      return NextResponse.json(
        { ok: false, error: "WebP 이미지만 저장할 수 있습니다." },
        { status: 400 },
      );
    }
    if (webp.byteLength === 0 || webp.byteLength > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { ok: false, error: "이미지 용량이 너무 큽니다. 다시 시도해 주세요." },
        { status: 400 },
      );
    }

    await saveAvatarWebp(auth.email, webp);
    const user = await buildAuthUser(auth.email);
    return NextResponse.json({
      ok: true,
      user,
    });
  } catch (error) {
    console.error("avatar POST failed", error);
    return NextResponse.json(
      { ok: false, error: "프로필 이미지 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  try {
    if (!isUserStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "프로필 저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireSessionUser();
    if (!auth.ok) {
      return auth.response;
    }

    await clearAvatar(auth.email);
    const user = await buildAuthUser(auth.email);
    return NextResponse.json({
      ok: true,
      user,
    });
  } catch (error) {
    console.error("avatar DELETE failed", error);
    return NextResponse.json(
      { ok: false, error: "프로필 이미지 삭제에 실패했습니다." },
      { status: 500 },
    );
  }
}
