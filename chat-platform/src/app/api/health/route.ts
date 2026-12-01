import { NextRequest } from "next/server";
import { chatOptions, jsonCors } from "@/lib/cors";
import { hasChatAdminConfig } from "@/lib/firebase-admin";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return chatOptions(req);
}

export async function GET(req: NextRequest) {
  const firebaseConfigured = hasChatAdminConfig();
  const ssoConfigured = Boolean((process.env.CHAT_INTEGRATION_SECRET || "").trim());
  const cloudinaryConfigured = Boolean(
    process.env.CHAT_CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CHAT_CLOUDINARY_API_KEY?.trim() &&
      process.env.CHAT_CLOUDINARY_API_SECRET?.trim(),
  );

  return jsonCors(req, {
    ok: true,
    service: "repair-series-chat-platform",
    firebaseConfigured,
    ssoConfigured,
    cloudinaryConfigured,
  });
}
