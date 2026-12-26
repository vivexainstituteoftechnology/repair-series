import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import sharp from "sharp";
import { getAdminDb } from "@/lib/firebase/admin";
import { getOptimizedLogoUrl } from "@/lib/branding/logo";
import { requireApiCaller, requireAdminOrInternal } from "@/lib/server/auth";
import { fetchWithTimeout } from "@/lib/server/fetchWithTimeout";
import { apiOptions, jsonWithCors } from "@/lib/server/http";
import { createRouteLogger } from "@/lib/server/logger";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_LOGO_BYTES = 3 * 1024 * 1024; // 3 MB

function signCloudinary(params: Record<string, string>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .filter((k) => params[k] != null && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto.createHash("sha1").update(`${toSign}${apiSecret}`).digest("hex");
}

/**
 * Admin-only single 512x512 PNG brand logo upload endpoint.
 * Validates PNG magic bytes + exact 512x512 dimensions, uploads once to Cloudinary,
 * persists URL into settings/app & settings/general, and returns all derived sizes.
 */
export async function POST(req: NextRequest) {
  const log = createRouteLogger("/api/admin/brand-logo", req.headers.get("x-request-id"));

  try {
    const caller = await requireApiCaller(req);
    requireAdminOrInternal(caller);

    const cloudName = String(
      process.env.CLOUDINARY_CLOUD_NAME || process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "",
    ).trim();
    const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
    const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
    if (!cloudName || !apiKey || !apiSecret) {
      return jsonWithCors(req, { error: "Cloudinary credentials are not configured." }, { status: 503 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return jsonWithCors(req, { error: "Upload a single 512×512 PNG file under field 'file'." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_LOGO_BYTES) {
      return jsonWithCors(req, { error: "Logo file must be between 1 byte and 3 MB." }, { status: 400 });
    }
    if (file.type && file.type !== "image/png") {
      return jsonWithCors(req, { error: "Only PNG images are allowed for the brand logo." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(PNG_MAGIC)) {
      return jsonWithCors(req, { error: "File is not a valid PNG image." }, { status: 400 });
    }

    const meta = await sharp(buffer).metadata();
    if (meta.format !== "png" || meta.width !== 512 || meta.height !== 512) {
      return jsonWithCors(
        req,
        {
          error: `Brand logo must be an exact 512×512 PNG (got ${meta.width || "?"}×${meta.height || "?"} ${meta.format || "unknown"}).`,
        },
        { status: 400 },
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const folder = "repair-series/brand";
    const publicId = "logo";
    const params: Record<string, string> = {
      folder,
      overwrite: "true",
      public_id: publicId,
      timestamp: String(timestamp),
    };
    const signature = signCloudinary(params, apiSecret);

    const uploadForm = new FormData();
    uploadForm.append("file", new Blob([new Uint8Array(buffer)], { type: "image/png" }), "logo.png");
    uploadForm.append("api_key", apiKey);
    uploadForm.append("timestamp", String(timestamp));
    uploadForm.append("folder", folder);
    uploadForm.append("public_id", publicId);
    uploadForm.append("overwrite", "true");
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
      throw new Error(payload?.error?.message || `Cloudinary upload failed (${res.status})`);
    }

    const updatedAtIso = new Date().toISOString();
    const versionTag = String(Date.now());
    const db = getAdminDb();
    await Promise.all([
      db.doc("settings/app").set(
        {
          brandLogoUrl: payload.secure_url,
          brandLogoUpdatedAt: versionTag,
          brandLogoUpdatedAtIso: updatedAtIso,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      ),
      db.doc("settings/general").set(
        {
          brandLogoUrl: payload.secure_url,
          brandLogoUpdatedAt: versionTag,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      ),
    ]);

    log.info("Updated dynamic 512x512 brand logo", { uid: caller.uid });

    return jsonWithCors(
      req,
      {
        ok: true,
        brandLogoUrl: payload.secure_url,
        brandLogoUpdatedAt: versionTag,
        variants: {
          favicon: getOptimizedLogoUrl(payload.secure_url, "favicon", versionTag),
          header: getOptimizedLogoUrl(payload.secure_url, "header", versionTag),
          appIcon: getOptimizedLogoUrl(payload.secure_url, "appIcon", versionTag),
          splash: getOptimizedLogoUrl(payload.secure_url, "splash", versionTag),
          full: getOptimizedLogoUrl(payload.secure_url, "full", versionTag),
        },
      },
      { status: 200 },
    );
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    log.error("Brand logo upload failed", {
      errorCode: "BRAND_LOGO_UPLOAD_FAILED",
      meta: { reason: String((err as Error)?.message || err).slice(0, 200) },
    });
    return jsonWithCors(
      req,
      { ok: false, error: String((err as Error)?.message || "Brand logo upload failed") },
      { status },
    );
  }
}
