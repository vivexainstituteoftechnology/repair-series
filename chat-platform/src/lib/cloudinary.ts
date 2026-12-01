import crypto from "node:crypto";

const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
]);

const ALLOWED_AUDIO_MIME = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
  "audio/wav",
  "audio/x-m4a",
]);

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateChatMediaFile(mime: string, size: number): "image" | "video" {
  const cleanMime = String(mime || "").split(";")[0].trim().toLowerCase();
  if (size <= 0 || size > MAX_BYTES) {
    throw Object.assign(
      new Error("File size must be between 1 byte and 10 MB."),
      { status: 400 },
    );
  }
  if (ALLOWED_IMAGE_MIME.has(cleanMime)) return "image";
  if (ALLOWED_AUDIO_MIME.has(cleanMime)) return "video"; // Cloudinary stores audio under resource_type=video
  throw Object.assign(
    new Error(`Unsupported file type (${cleanMime || "unknown"}). Allowed: JPG, PNG, WebP, or WebM/M4A/MP3 audio.`),
    { status: 400 },
  );
}

export async function uploadChatMediaToCloudinary(params: {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  folder?: string;
}): Promise<{ url: string; publicId: string; resourceType: "image" | "video"; duration?: number }> {
  const cloudName = (process.env.CHAT_CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = (process.env.CHAT_CLOUDINARY_API_KEY || "").trim();
  const apiSecret = (process.env.CHAT_CLOUDINARY_API_SECRET || "").trim();

  if (!cloudName || !apiKey || !apiSecret) {
    throw Object.assign(
      new Error("Chat Cloudinary account is not configured (CHAT_CLOUDINARY_*)."),
      { status: 503, code: "CHAT_CLOUDINARY_NOT_CONFIGURED" },
    );
  }

  const resourceType = validateChatMediaFile(params.mimeType, params.buffer.byteLength);
  const folder = params.folder || "repair-series-chat";
  const timestamp = Math.floor(Date.now() / 1000);

  const signatureBase = `folder=${folder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash("sha1").update(signatureBase).digest("hex");

  const form = new FormData();
  form.append(
    "file",
    new Blob([new Uint8Array(params.buffer)], { type: params.mimeType }),
    params.filename,
  );
  form.append("api_key", apiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", folder);
  form.append("signature", signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    cloudName,
  )}/${resourceType}/upload`;

  const res = await fetch(endpoint, { method: "POST", body: form });
  const data = (await res.json().catch(() => ({}))) as {
    secure_url?: string;
    public_id?: string;
    duration?: number;
    error?: { message?: string };
  };

  if (!res.ok || !data.secure_url) {
    throw Object.assign(
      new Error(data.error?.message || "Cloudinary upload failed."),
      { status: 502 },
    );
  }

  return {
    url: data.secure_url,
    publicId: String(data.public_id || ""),
    resourceType,
    duration: typeof data.duration === "number" ? Math.round(data.duration) : undefined,
  };
}
