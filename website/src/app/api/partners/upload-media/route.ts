import { NextRequest } from "next/server";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";
import { requireApiCaller } from "@/lib/server/auth";
import {
  authorizeUpload,
  buildPublicImageKey,
  isCloudinaryConfigured,
  metaFromForm,
  optimizeImageBuffer,
  parseUploadKind,
  shouldOverwriteCloudinary,
  uploadImageToCloudinary,
  validateImageBuffer,
  type UploadMeta,
} from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

function decodeBase64Payload(raw: string): { buffer: Buffer; claimedType?: string } {
  const trimmed = String(raw || "").trim();
  const dataUrlMatch = /^data:([^;]+);base64,(.+)$/i.exec(trimmed);
  if (dataUrlMatch) {
    return {
      claimedType: dataUrlMatch[1],
      buffer: Buffer.from(dataUrlMatch[2], "base64"),
    };
  }
  return {
    buffer: Buffer.from(trimmed, "base64"),
  };
}

export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const contentTypeHeader = (req.headers.get("content-type") || "").toLowerCase();

    let buffer: Buffer;
    let claimedType: string | undefined;
    let fileName: string | undefined;
    let meta: UploadMeta;

    if (contentTypeHeader.includes("multipart/form-data")) {
      const form = await req.formData();
      const fileEntry = form.get("file");
      if (!fileEntry || typeof (fileEntry as Blob).arrayBuffer !== "function") {
        return jsonWithCors(req, { error: "Missing image file" }, { status: 400 });
      }
      const fileBlob = fileEntry as File;
      buffer = Buffer.from(await fileBlob.arrayBuffer());
      claimedType = fileBlob.type || undefined;
      fileName = fileBlob.name || undefined;
      meta = metaFromForm(form, caller);
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        kind?: string;
        ownerId?: string;
        bookingId?: string;
        side?: string;
        slot?: string;
        dataUrl?: string;
        base64?: string;
        contentType?: string;
        fileName?: string;
      };
      const cleanJsonStr = (val?: string) => {
        const s = String(val ?? "").trim();
        return !s || s === "undefined" || s === "null" ? undefined : s;
      };
      const kind = parseUploadKind(body.kind);
      meta = {
        kind,
        ownerId: cleanJsonStr(body.ownerId) || caller.uid,
        bookingId: cleanJsonStr(body.bookingId),
        side: cleanJsonStr(body.side),
        slot: cleanJsonStr(body.slot),
      };
      const decoded = decodeBase64Payload(body.dataUrl || body.base64 || "");
      buffer = decoded.buffer;
      claimedType = body.contentType || decoded.claimedType;
      fileName = body.fileName;
    }

    await authorizeUpload(caller, meta);

    if (!isCloudinaryConfigured()) {
      return jsonWithCors(
        req,
        { error: "Cloudinary media storage is not configured on the server" },
        { status: 503 },
      );
    }

    const validated = validateImageBuffer(buffer, claimedType);
    const optimized = await optimizeImageBuffer(buffer, validated.contentType);
    const publicId = buildPublicImageKey({
      ...meta,
      contentType: optimized.contentType,
    });

    const uploaded = await uploadImageToCloudinary({
      body: optimized.buffer,
      contentType: optimized.contentType,
      publicId,
      overwrite: shouldOverwriteCloudinary(meta.kind),
      fileName,
    });

    return jsonWithCors(req, {
      ok: true,
      url: uploaded.url,
      publicId: uploaded.publicId,
      bytes: uploaded.bytes,
      contentType: uploaded.contentType,
    });
  } catch (err: unknown) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to upload media") },
      { status },
    );
  }
}
