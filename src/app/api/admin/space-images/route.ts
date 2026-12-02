import { NextResponse } from "next/server";
import { processSpaceImageToWebp } from "@/lib/process-space-image";
import { requireAdminOrOwnerSession } from "@/lib/session";
import {
  isSpaceImageStoreConfigured,
  saveSpaceImageWebp,
} from "@/lib/space-image-store";
import { isWebpBytes } from "@/lib/webp";

const MAX_UPLOAD_BYTES = 8_000_000;
const MAX_STORED_BYTES = 800_000;

export async function POST(request: Request) {
  try {
    if (!isSpaceImageStoreConfigured()) {
      return NextResponse.json(
        { ok: false, error: "저장소가 연결되지 않았습니다." },
        { status: 503 },
      );
    }

    const auth = await requireAdminOrOwnerSession();
    if (!auth.ok) {
      return auth.response;
    }

    const form = await request.formData();
    const file = form.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, error: "이미지 파일이 필요합니다." },
        { status: 400 },
      );
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { ok: false, error: "이미지 용량이 너무 큽니다. 다시 시도해 주세요." },
        { status: 400 },
      );
    }

    const webp = isWebpBytes(buffer)
      ? buffer
      : await processSpaceImageToWebp(buffer);

    if (webp.byteLength === 0 || webp.byteLength > MAX_STORED_BYTES) {
      return NextResponse.json(
        { ok: false, error: "이미지 처리 결과가 너무 큽니다. 다시 시도해 주세요." },
        { status: 400 },
      );
    }
    if (!isWebpBytes(webp)) {
      return NextResponse.json(
        { ok: false, error: "WebP 이미지만 저장할 수 있습니다." },
        { status: 400 },
      );
    }

    const saved = await saveSpaceImageWebp(webp);
    return NextResponse.json({ ok: true, url: saved.url, id: saved.id });
  } catch (error) {
    console.error("admin space image POST failed", error);
    return NextResponse.json(
      { ok: false, error: "이미지 저장에 실패했습니다." },
      { status: 500 },
    );
  }
}
