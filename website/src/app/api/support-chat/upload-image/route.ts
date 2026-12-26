import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { requireApiCaller } from "@/lib/server/auth";
import { fetchWithTimeout } from "@/lib/server/fetchWithTimeout";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";
import { enforceRateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

function signParams(params: Record<string, string>, secret: string): string {
  const toSign = Object.keys(params)
    .filter((k) => params[k] != null && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(`${toSign}${secret}`).digest("hex");
}

/**
 * Authenticated image upload endpoint for in-project Help & Support / Booking Chat.
 * Uploads to main Cloudinary account under repair-series/support-chat.
 */
export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, {
    bucket: "support-chat-upload",
    limit: 20,
    windowMs: 60_000,
  });
  if (limited) return limited;

  const log = createRouteLogger("/api/support-chat/upload-image", req.headers.get("x-request-id"));

  try {
    const caller = await requireApiCaller(req);
    const cloudName = String(
      process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "",
    ).trim();
    const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
    const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
    if (!cloudName || !apiKey || !apiSecret) {
      return jsonWithCors(req, { error: "Image upload is not configured." }, { status: 503 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonWithCors(req, { error: "Attach an image under field 'file'." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
      return jsonWithCors(req, { error: "Image must be between 1 byte and 5 MB." }, { status: 400 });
    }
    if (file.type && !ALLOWED_MIME.has(file.type)) {
      return jsonWithCors(req, { error: "Only JPG, PNG, or WebP images are supported." }, { status: 400 });
    }

    const convId = String(formData.get("conversationId") || "general")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 64);
    const publicId = `msg_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const folder = `repair-series/support-chat/${convId || "general"}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signParams(
      { folder, public_id: publicId, timestamp: String(timestamp) },
      apiSecret,
    );

    const uploadForm = new FormData();
    uploadForm.append("file", file);
    uploadForm.append("api_key", apiKey);
    uploadForm.append("timestamp", String(timestamp));
    uploadForm.append("folder", folder);
    uploadForm.append("public_id", publicId);
    uploadForm.append("signature", signature);

    const res = await fetchWithTimeout(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      { method: "POST", body: uploadForm, timeoutMs: 15_000 },
    );
    const payload = (await res.json().catch(() => ({}))) as {
      secure_url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !payload.secure_url) {
      throw new Error(payload?.error?.message || `Upload failed (${res.status})`);
    }

    log.info("Uploaded chat image", { uid: caller.uid, meta: { convId } });
    return jsonWithCors(req, { ok: true, imageUrl: payload.secure_url }, { status: 201 });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    log.error("Support chat image upload failed", {
      errorCode: "CHAT_UPLOAD_FAILED",
      meta: { reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { ok: false, error: String((err as Error)?.message || "Upload failed") },
      { status },
    );
  }
}
