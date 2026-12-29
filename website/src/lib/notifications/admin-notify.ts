import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { getAdminDb, getAdminMessaging } from "@/lib/firebase/admin";

export interface DirectNotifyUserParams {
  collection: "customers" | "technicians" | "adminUsers";
  uid: string;
  eventType: string;
  title: string;
  body: string;
  type?: "booking" | "payment" | "kyc" | "wall_panel" | "broadcast" | "system";
  bookingId?: string;
  link?: string;
  data?: Record<string, string>;
  channelId?: string;
  sound?: string;
  dedupeKey?: string;
}

export interface AdminNotifyParams {
  eventType: string;
  title: string;
  body: string;
  priority?: "normal" | "high";
  category?: "booking" | "partner" | "payout" | "settlement" | "refund" | "wall_panel" | "system";
  bookingId?: string;
  customerId?: string;
  technicianId?: string;
  wallPanelBookingId?: string;
  payoutRequestId?: string;
  link?: string;
  data?: Record<string, string>;
  dedupeKey?: string;
}

export interface BroadcastParams {
  broadcastId?: string;
  title: string;
  body: string;
  segmentNote?: string;
  audience?: "customers" | "partners" | "all";
  link?: string;
  adminUid: string;
}

const INVALID_FCM_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

function isExpoToken(token: string): boolean {
  return token.startsWith("ExponentPushToken[") || token.startsWith("ExpoPushToken[");
}

function collectTokensFromRecord(data: Record<string, unknown> | undefined): {
  fcmTokens: string[];
  expoTokens: string[];
} {
  const fcmSet = new Set<string>();
  const expoSet = new Set<string>();
  if (!data) return { fcmTokens: [], expoTokens: [] };

  const addCandidate = (raw: unknown) => {
    const val = typeof raw === "string" ? raw.trim() : "";
    if (!val || val.length < 16) return;
    if (isExpoToken(val)) expoSet.add(val);
    else fcmSet.add(val);
  };

  for (const field of ["fcmToken", "devicePushToken", "expoPushToken", "pushToken"]) {
    addCandidate(data[field]);
  }
  for (const listField of ["fcmTokens", "expoTokens", "expoPushTokens", "pushTokens"]) {
    const arr = data[listField];
    if (Array.isArray(arr)) {
      arr.forEach(addCandidate);
    }
  }

  return {
    fcmTokens: Array.from(fcmSet),
    expoTokens: Array.from(expoSet),
  };
}

async function pruneUserInvalidTokens(
  db: Firestore,
  collection: "customers" | "technicians" | "adminUsers",
  uid: string,
  invalidFcm: string[],
  invalidExpo: string[],
): Promise<void> {
  if (!invalidFcm.length && !invalidExpo.length) return;
  const ref = db.doc(`${collection}/${uid}`);
  const snap = await ref.get().catch(() => null);
  const data = snap?.data() || {};

  const patch: Record<string, unknown> = {};
  if (invalidFcm.length) {
    patch.fcmTokens = FieldValue.arrayRemove(...invalidFcm);
    if (typeof data.fcmToken === "string" && invalidFcm.includes(data.fcmToken)) {
      patch.fcmToken = FieldValue.delete();
    }
    if (typeof data.devicePushToken === "string" && invalidFcm.includes(data.devicePushToken)) {
      patch.devicePushToken = FieldValue.delete();
    }
  }
  if (invalidExpo.length) {
    patch.expoTokens = FieldValue.arrayRemove(...invalidExpo);
    patch.expoPushTokens = FieldValue.arrayRemove(...invalidExpo);
    if (typeof data.expoPushToken === "string" && invalidExpo.includes(data.expoPushToken)) {
      patch.expoPushToken = FieldValue.delete();
    }
  }
  await ref.set(patch, { merge: true }).catch(() => undefined);
}

function stringifyData(raw?: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (v != null && String(v).trim() !== "") {
      out[k] = String(v);
    }
  }
  return out;
}

async function claimDedupeKey(dedupeKey?: string): Promise<boolean> {
  if (!dedupeKey) return true;
  const safeId = dedupeKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 180);
  try {
    await getAdminDb()
      .doc(`notificationDeliveries/${safeId}`)
      .create({
        dedupeKey: safeId,
        createdAt: FieldValue.serverTimestamp(),
      });
    return true;
  } catch (err: unknown) {
    const code = (err as { code?: number | string })?.code;
    const msg = String((err as { message?: string })?.message || "");
    if (code === 6 || code === "6" || code === "already-exists" || /already exists/i.test(msg)) {
      return false;
    }
    console.warn("[admin-notify] dedupe check failed:", msg);
    return true;
  }
}

async function sendExpoPushBatch(
  tokens: string[],
  title: string,
  body: string,
  data: Record<string, string>,
  channelId: string,
  sound: string,
): Promise<{ sent: number; invalid: string[] }> {
  let sent = 0;
  const invalid: string[] = [];

  for (let i = 0; i < tokens.length; i += 100) {
    const chunk = tokens.slice(i, i + 100);
    const messages = chunk.map((to) => ({
      to,
      title,
      body,
      data,
      sound,
      channelId,
      priority: "high" as const,
    }));

    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });

    if (!res.ok) {
      console.warn("[push] Expo HTTP error:", res.status);
      continue;
    }

    const json = (await res.json().catch(() => ({}))) as {
      data?: Array<{ status?: string; message?: string; details?: { error?: string } }>;
    };
    const tickets = Array.isArray(json.data) ? json.data : [];
    tickets.forEach((ticket, idx) => {
      if (ticket?.status === "ok") {
        sent += 1;
        return;
      }
      const errCode = String(ticket?.details?.error || ticket?.message || "unknown");
      console.warn("[push] Expo ticket error:", errCode, ticket?.message || "");
      if (ticket?.status === "error" && errCode === "DeviceNotRegistered") {
        invalid.push(chunk[idx]);
      }
    });
  }

  return { sent, invalid };
}

export async function sendChunkedMulticast(params: {
  fcmTokens: string[];
  expoTokens: string[];
  title: string;
  body: string;
  data?: Record<string, string>;
  channelId?: string;
  sound?: string;
  link?: string;
}): Promise<{
  fcmSent: number;
  expoSent: number;
  invalidFcm: string[];
  invalidExpo: string[];
}> {
  const fcmTokens = Array.from(new Set(params.fcmTokens.filter(Boolean)));
  const expoTokens = Array.from(new Set(params.expoTokens.filter(Boolean)));
  const payloadData = stringifyData({
    ...(params.data || {}),
    ...(params.link ? { link: params.link } : {}),
  });

  let fcmSent = 0;
  const invalidFcm: string[] = [];

  if (fcmTokens.length > 0) {
    try {
      const messaging = await getAdminMessaging();
      for (let i = 0; i < fcmTokens.length; i += 400) {
        const chunk = fcmTokens.slice(i, i + 400);
        const res = await messaging.sendEachForMulticast({
          tokens: chunk,
          notification: {
            title: params.title,
            body: params.body,
          },
          data: payloadData,
          android: {
            priority: "high",
            notification: {
              channelId: params.channelId || "booking-updates-v2",
              sound: params.sound || "default",
            },
          },
          apns: {
            payload: {
              aps: {
                sound: params.sound || "default",
                contentAvailable: true,
              },
            },
          },
          webpush: {
            headers: {
              Urgency: "high",
            },
            notification: {
              title: params.title,
              body: params.body,
              icon: "/favicon.ico",
            },
            fcmOptions: {
              link: params.link || "/",
            },
          },
        });
        fcmSent += res.successCount;
        res.responses.forEach((resp, idx) => {
          if (!resp.success && resp.error?.code && INVALID_FCM_CODES.has(resp.error.code)) {
            invalidFcm.push(chunk[idx]);
          } else if (!resp.success && resp.error) {
            console.warn("[push] FCM send error:", resp.error.code, resp.error.message);
          }
        });
      }
    } catch (err) {
      console.warn("[push] FCM multicast unavailable:", err instanceof Error ? err.message : String(err));
    }
  }

  let expoSent = 0;
  let invalidExpo: string[] = [];
  if (expoTokens.length > 0) {
    try {
      const expoRes = await sendExpoPushBatch(
        expoTokens,
        params.title,
        params.body,
        payloadData,
        params.channelId || "booking-updates-v2",
        params.sound || "default",
      );
      expoSent = expoRes.sent;
      invalidExpo = expoRes.invalid;
    } catch (err) {
      console.warn("[push] Expo push failed:", err instanceof Error ? err.message : String(err));
    }
  }

  return { fcmSent, expoSent, invalidFcm, invalidExpo };
}

export async function notifyUser(params: DirectNotifyUserParams) {
  const uid = String(params.uid || "").trim();
  if (!uid) return { ok: false, skipped: "missing_uid" as const };

  const claimed = await claimDedupeKey(params.dedupeKey);
  if (!claimed) return { ok: true, deduplicated: true as const };

  const db = getAdminDb();
  const snap = await db.doc(`${params.collection}/${uid}`).get();
  const docData = snap.exists ? (snap.data() as Record<string, unknown>) : {};
  const { fcmTokens, expoTokens } = collectTokensFromRecord(docData);

  const delivery = await sendChunkedMulticast({
    fcmTokens,
    expoTokens,
    title: params.title,
    body: params.body,
    data: {
      eventType: params.eventType,
      type: params.type || "system",
      ...(params.bookingId ? { bookingId: params.bookingId } : {}),
      ...(params.data || {}),
    },
    channelId: params.channelId,
    sound: params.sound,
    link: params.link,
  });

  if (delivery.invalidFcm.length || delivery.invalidExpo.length) {
    await pruneUserInvalidTokens(db, params.collection, uid, delivery.invalidFcm, delivery.invalidExpo);
  }

  await db
    .collection(`${params.collection}/${uid}/notifications`)
    .add({
      eventType: params.eventType,
      type: params.type || "system",
      title: params.title,
      body: params.body,
      bookingId: params.bookingId || null,
      link: params.link || null,
      data: params.data || {},
      read: false,
      createdAt: FieldValue.serverTimestamp(),
      delivery: {
        fcmSent: delivery.fcmSent,
        expoSent: delivery.expoSent,
        totalTokens: fcmTokens.length + expoTokens.length,
      },
    })
    .catch((err) => {
      console.warn("[admin-notify] Failed writing user inbox:", err);
    });

  return { ok: true, delivery, totalTokens: fcmTokens.length + expoTokens.length };
}

export async function notifyAdmins(params: AdminNotifyParams) {
  const claimed = await claimDedupeKey(params.dedupeKey);
  if (!claimed) return { ok: true, deduplicated: true as const };

  const db = getAdminDb();
  const link = params.link || (params.bookingId ? "/bookings" : "/notifications");

  const inboxRef = await db.collection("adminNotifications").add({
    eventType: params.eventType,
    priority: params.priority || "normal",
    category: params.category || "system",
    title: params.title,
    body: params.body,
    bookingId: params.bookingId || null,
    customerId: params.customerId || null,
    technicianId: params.technicianId || null,
    wallPanelBookingId: params.wallPanelBookingId || null,
    payoutRequestId: params.payoutRequestId || null,
    link,
    data: params.data || {},
    read: false,
    readBy: [],
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  const adminsSnap = await db.collection("adminUsers").limit(100).get();
  const activeAdmins = adminsSnap.docs.filter((doc) => {
    const d = doc.data() || {};
    const status = String(d.status || "").toLowerCase();
    return (status === "active" || d.active === true) && status !== "inactive" && status !== "suspended";
  });

  const allFcm: string[] = [];
  const allExpo: string[] = [];
  const tokenOwnerMap = new Map<string, string>();

  for (const adminDoc of activeAdmins) {
    const { fcmTokens, expoTokens } = collectTokensFromRecord(adminDoc.data() as Record<string, unknown>);
    for (const t of fcmTokens) {
      allFcm.push(t);
      tokenOwnerMap.set(t, adminDoc.id);
    }
    for (const t of expoTokens) {
      allExpo.push(t);
      tokenOwnerMap.set(t, adminDoc.id);
    }
  }

  const delivery = await sendChunkedMulticast({
    fcmTokens: allFcm,
    expoTokens: allExpo,
    title: params.title,
    body: params.body,
    data: {
      eventType: params.eventType,
      priority: params.priority || "normal",
      category: params.category || "system",
      adminNotificationId: inboxRef.id,
      ...(params.bookingId ? { bookingId: params.bookingId } : {}),
      ...(params.technicianId ? { technicianId: params.technicianId } : {}),
      ...(params.customerId ? { customerId: params.customerId } : {}),
      ...(params.wallPanelBookingId ? { wallPanelBookingId: params.wallPanelBookingId } : {}),
      ...(params.payoutRequestId ? { payoutRequestId: params.payoutRequestId } : {}),
      ...(params.data || {}),
    },
    link,
  });

  if (delivery.invalidFcm.length || delivery.invalidExpo.length) {
    const pruneByAdmin = new Map<string, { fcm: string[]; expo: string[] }>();
    for (const t of delivery.invalidFcm) {
      const uid = tokenOwnerMap.get(t);
      if (!uid) continue;
      const entry = pruneByAdmin.get(uid) || { fcm: [], expo: [] };
      entry.fcm.push(t);
      pruneByAdmin.set(uid, entry);
    }
    for (const t of delivery.invalidExpo) {
      const uid = tokenOwnerMap.get(t);
      if (!uid) continue;
      const entry = pruneByAdmin.get(uid) || { fcm: [], expo: [] };
      entry.expo.push(t);
      pruneByAdmin.set(uid, entry);
    }
    await Promise.all(
      Array.from(pruneByAdmin.entries()).map(([uid, toks]) =>
        pruneUserInvalidTokens(db, "adminUsers", uid, toks.fcm, toks.expo),
      ),
    );
  }

  return {
    ok: true,
    inboxId: inboxRef.id,
    activeAdmins: activeAdmins.length,
    totalTokens: allFcm.length + allExpo.length,
    delivery,
  };
}

export async function executeBroadcast(params: BroadcastParams) {
  const title = String(params.title || "").trim();
  const body = String(params.body || "").trim();
  if (!title || !body) {
    throw Object.assign(new Error("Broadcast title and body are required"), { status: 400 });
  }

  const db = getAdminDb();
  const audience = params.audience || "all";
  const broadcastRef = params.broadcastId
    ? db.doc(`broadcastNotifications/${params.broadcastId}`)
    : db.collection("broadcastNotifications").doc();

  await broadcastRef.set(
    {
      title,
      body,
      segmentNote: String(params.segmentNote || "").trim() || null,
      audience,
      status: "processing",
      processed: false,
      createdBy: params.adminUid,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  const collections: Array<"customers" | "technicians"> =
    audience === "customers"
      ? ["customers"]
      : audience === "partners"
        ? ["technicians"]
        : ["customers", "technicians"];

  let recipients = 0;
  let tokensTargeted = 0;
  let fcmSent = 0;
  let expoSent = 0;
  let inboxWritten = 0;

  for (const coll of collections) {
    const snap = await db.collection(coll).limit(2000).get();
    const fcmAll: string[] = [];
    const expoAll: string[] = [];
    const tokenOwner = new Map<string, string>();
    const targetIds: string[] = [];

    for (const d of snap.docs) {
      const data = (d.data() || {}) as Record<string, unknown>;
      if (data.deleted === true || data.isDeleted === true) continue;
      targetIds.push(d.id);
      const { fcmTokens, expoTokens } = collectTokensFromRecord(data);
      for (const t of fcmTokens) {
        fcmAll.push(t);
        tokenOwner.set(t, d.id);
      }
      for (const t of expoTokens) {
        expoAll.push(t);
        tokenOwner.set(t, d.id);
      }
    }

    recipients += targetIds.length;
    tokensTargeted += fcmAll.length + expoAll.length;

    const pushRes = await sendChunkedMulticast({
      fcmTokens: fcmAll,
      expoTokens: expoAll,
      title,
      body,
      data: {
        eventType: "broadcast",
        type: "broadcast",
        broadcastId: broadcastRef.id,
      },
      link: params.link || (coll === "customers" ? "/dashboard/bookings" : "/"),
    });

    fcmSent += pushRes.fcmSent;
    expoSent += pushRes.expoSent;

    for (let i = 0; i < targetIds.length; i += 400) {
      const batch = db.batch();
      const slice = targetIds.slice(i, i + 400);
      for (const uid of slice) {
        const ref = db.collection(`${coll}/${uid}/notifications`).doc();
        batch.set(ref, {
          eventType: "broadcast",
          type: "broadcast",
          broadcastId: broadcastRef.id,
          title,
          body,
          link: params.link || null,
          read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
      inboxWritten += slice.length;
    }

    if (pushRes.invalidFcm.length || pushRes.invalidExpo.length) {
      const pruneByUser = new Map<string, { fcm: string[]; expo: string[] }>();
      for (const t of pushRes.invalidFcm) {
        const uid = tokenOwner.get(t);
        if (!uid) continue;
        const entry = pruneByUser.get(uid) || { fcm: [], expo: [] };
        entry.fcm.push(t);
        pruneByUser.set(uid, entry);
      }
      for (const t of pushRes.invalidExpo) {
        const uid = tokenOwner.get(t);
        if (!uid) continue;
        const entry = pruneByUser.get(uid) || { fcm: [], expo: [] };
        entry.expo.push(t);
        pruneByUser.set(uid, entry);
      }
      await Promise.all(
        Array.from(pruneByUser.entries()).map(([uid, toks]) =>
          pruneUserInvalidTokens(db, coll, uid, toks.fcm, toks.expo),
        ),
      );
    }
  }

  const stats = { recipients, tokensTargeted, fcmSent, expoSent, inboxWritten };
  await broadcastRef.set(
    {
      processed: true,
      status: "sent",
      stats,
      processedAt: FieldValue.serverTimestamp(),
      processedBy: params.adminUid,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  return { ok: true, broadcastId: broadcastRef.id, stats };
}
