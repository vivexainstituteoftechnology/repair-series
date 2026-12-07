import * as ImagePicker from "expo-image-picker";
import { PartnerApi, PartnerMediaUploadKind } from "./apiClient";

const MAX_UPLOAD_IMAGE_BYTES = 11 * 1024 * 1024;

function extensionForMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes("png")) return "png";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("gif")) return "gif";
  return "jpg";
}

function normalizeMime(mime?: string | null): string {
  const lower = String(mime || "").trim().toLowerCase();
  if (lower === "image/png" || lower === "image/webp" || lower === "image/gif") {
    return lower;
  }
  return "image/jpeg";
}

/**
 * Uploads an ImagePickerAsset to /api/partners/upload-media using multipart/form-data
 * from the local file URI (no multi-MB base64 inflation on native) with web dataUrl fallback.
 */
export async function uploadPickedImageAsset(
  asset: ImagePicker.ImagePickerAsset,
  meta: {
    kind: PartnerMediaUploadKind;
    ownerId?: string;
    bookingId?: string;
    side?: string;
    slot?: string;
  },
): Promise<string> {
  if (asset.fileSize && asset.fileSize > MAX_UPLOAD_IMAGE_BYTES) {
    throw new Error("Selected photo exceeds 11 MB. Please crop it or capture a smaller photo.");
  }

  const mimeType = normalizeMime(asset.mimeType);
  const ext = extensionForMime(mimeType);
  const slug = (meta.side || meta.slot || meta.kind || "photo")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-");
  const fileName = `${slug}-${Date.now()}.${ext}`;

  const dataUrl = asset.base64 ? `data:${mimeType};base64,${asset.base64}` : undefined;
  const fileUri = asset.uri || undefined;

  if (!fileUri && !dataUrl) {
    throw new Error("Could not read selected image file. Please try another photo.");
  }

  const uploaded = await PartnerApi.uploadMedia({
    kind: meta.kind,
    fileUri,
    mimeType,
    fileName,
    dataUrl,
    ownerId: meta.ownerId,
    bookingId: meta.bookingId,
    side: meta.side,
    slot: meta.slot,
  });

  if (!uploaded?.url) {
    throw new Error("Server did not return a valid uploaded image URL.");
  }
  return uploaded.url;
}
