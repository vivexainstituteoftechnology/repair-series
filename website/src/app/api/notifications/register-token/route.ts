import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireApiCaller } from "@/lib/server/auth";
import { apiOptions, jsonWithCors, publicErrorMessage } from "@/lib/server/http";

export const runtime = "nodejs";

type RoleTarget = "customer" | "partner" | "technician" | "admin";

export function OPTIONS(req: NextRequest) {
  return apiOptions(req);
}

/**
 * Unified server-side push token registration endpoint.
 * Saves Expo/FCM tokens via Firebase Admin SDK so client Firestore rule
 * variations never block token persistence across website, user-app1,
 * partner-app, or admin-panel.
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await requireApiCaller(req);
    const uid = String(caller.uid || "").trim();
    if (!uid) {
      return jsonWithCors(req, { error: "Sign in required" }, { status: 401 });
    }

    const body = (await req.json().catch(() => ({}))) as {
      token?: string;
      tokenType?: "fcm" | "expo";
      role?: RoleTarget;
      platform?: string;
      device?: string;
      permission?: string;
    };

    const token = String(body.token || "").trim();
    if (!token || token.length < 16 || token.length > 4096) {
      return jsonWithCors(req, { error: "Invalid push token" }, { status: 400 });
    }

    const role: RoleTarget =
      body.role === "admin" ||
      body.role === "partner" ||
      body.role === "technician" ||
      body.role === "customer"
        ? body.role
        : "customer";

    const isExpoToken =
      body.tokenType === "expo" ||
      token.startsWith("ExponentPushToken[") ||
      token.startsWith("ExpoPushToken[");

    const db = getAdminDb();
    let collection: "customers" | "technicians" | "adminUsers" = "customers";

    if (role === "admin") {
      const adminSnap = await db.doc(`adminUsers/${uid}`).get();
      const adminData = adminSnap.data() || {};
      const activeAdmin =
        adminSnap.exists &&
        (String(adminData.status || "").toLowerCase() === "active" || adminData.active === true) &&
        String(adminData.status || "").toLowerCase() !== "inactive";
      if (!activeAdmin && caller.role !== "admin") {
        return jsonWithCors(req, { error: "Admin access required" }, { status: 403 });
      }
      collection = "adminUsers";
    } else if (role === "partner" || role === "technician") {
      // Allow registered partners even before KYC approval so they receive KYC approval alerts.
      const techSnap = await db.doc(`technicians/${uid}`).get();
      if (!techSnap.exists) {
        return jsonWithCors(req, { error: "Partner profile not found" }, { status: 403 });
      }
      collection = "technicians";
    }

    const ref = db.doc(`${collection}/${uid}`);
    const platform = String(body.platform || "unknown").slice(0, 60);
    const device = String(body.device || platform || "unknown").slice(0, 120);
    const permission = String(body.permission || "granted").slice(0, 40);

    const patch: Record<string, unknown> = {
      notificationPermission: permission,
      pushPlatform: platform,
      pushDevice: device,
      pushError: FieldValue.delete(),
      pushTokenUpdatedAt: FieldValue.serverTimestamp(),
      lastTokenUpdatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (isExpoToken) {
      patch.expoPushToken = token;
      patch.expoTokens = FieldValue.arrayUnion(token);
      patch.expoPushTokens = FieldValue.arrayUnion(token);
    } else {
      patch.fcmToken = token;
      patch.devicePushToken = token;
      patch.fcmTokens = FieldValue.arrayUnion(token);
    }

    await ref.set(patch, { merge: true });

    return jsonWithCors(req, {
      ok: true,
      uid,
      collection,
      tokenType: isExpoToken ? "expo" : "fcm",
    });
  } catch (err) {
    const status = Number((err as { status?: number })?.status) || 500;
    return jsonWithCors(
      req,
      { error: publicErrorMessage(err, "Failed to register push token") },
      { status },
    );
  }
}
