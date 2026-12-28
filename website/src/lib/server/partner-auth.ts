import crypto from "crypto";
import type { Auth } from "firebase-admin/auth";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { parseIndiaMobile, phoneLookupValues } from "@/lib/auth/phone";
import { isPartnerAssignable } from "@/lib/booking/slot-allocation";
import type { ApiCaller } from "@/lib/server/auth";

export type TechnicianRecord = {
  id: string;
  data: Record<string, unknown>;
};

export async function findTechnicianByIdentifier(
  db: Firestore,
  rawIdentifier: string,
): Promise<TechnicianRecord | null> {
  const input = String(rawIdentifier || "").trim();
  if (!input) return null;

  const seen = new Set<string>();
  const matches: TechnicianRecord[] = [];

  if (input.includes("@")) {
    const emailLower = input.toLowerCase();
    for (const candidate of [input, emailLower]) {
      const snap = await db
        .collection("technicians")
        .where("email", "==", candidate)
        .limit(5)
        .get()
        .catch(() => null);
      for (const docSnap of snap?.docs || []) {
        if (seen.has(docSnap.id)) continue;
        seen.add(docSnap.id);
        matches.push({ id: docSnap.id, data: docSnap.data() as Record<string, unknown> });
      }
    }
  } else {
    const parsed = parseIndiaMobile(input);
    if (!parsed.ok) return null;
    const normSnap = await db
      .collection("technicians")
      .where("phoneNormalized", "==", parsed.e164)
      .limit(5)
      .get()
      .catch(() => null);
    for (const docSnap of normSnap?.docs || []) {
      if (seen.has(docSnap.id)) continue;
      seen.add(docSnap.id);
      matches.push({ id: docSnap.id, data: docSnap.data() as Record<string, unknown> });
    }
    for (const phoneCandidate of phoneLookupValues(parsed.e164)) {
      const snap = await db
        .collection("technicians")
        .where("phone", "==", phoneCandidate)
        .limit(5)
        .get()
        .catch(() => null);
      for (const docSnap of snap?.docs || []) {
        if (seen.has(docSnap.id)) continue;
        seen.add(docSnap.id);
        matches.push({ id: docSnap.id, data: docSnap.data() as Record<string, unknown> });
      }
    }
  }

  if (!matches.length) return null;
  matches.sort((a, b) => {
    const score = (rec: Record<string, unknown>) =>
      (isPartnerAssignable(rec) ? 1000 : 0) + Number(rec.completedBookings || 0);
    return score(b.data) - score(a.data);
  });
  return matches[0]!;
}

export async function verifyFirebaseEmailPassword(
  email: string,
  password: string,
): Promise<{ localId: string; idToken: string } | null> {
  const apiKey = String(
    process.env.FIREBASE_WEB_API_KEY ||
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      "",
  ).trim();
  if (!apiKey) {
    throw Object.assign(new Error("Firebase Web API key is not configured on the server"), {
      status: 503,
    });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        email: email.trim(),
        password,
        returnSecureToken: true,
      }),
    },
  ).finally(() => clearTimeout(timer));
  const payload = (await res.json().catch(() => ({}))) as {
    localId?: string;
    idToken?: string;
    error?: { message?: string };
  };
  if (!res.ok || !payload.localId) {
    const code = String(payload.error?.message || "");
    if (
      code.includes("INVALID_PASSWORD") ||
      code.includes("INVALID_LOGIN_CREDENTIALS") ||
      code.includes("EMAIL_NOT_FOUND")
    ) {
      return null;
    }
    if (code.includes("TOO_MANY_ATTEMPTS")) {
      throw Object.assign(new Error("Too many failed attempts. Try again later."), { status: 429 });
    }
    if (code.includes("USER_DISABLED")) {
      throw Object.assign(new Error("This account has been disabled."), { status: 403 });
    }
    return null;
  }
  return { localId: payload.localId, idToken: String(payload.idToken || "") };
}

export async function ensurePartnerFirebaseUser(
  adminAuth: Auth,
  partnerId: string,
  partnerData: Record<string, unknown>,
): Promise<void> {
  const email = String(partnerData.email || "").trim().toLowerCase() || undefined;
  const rawPhone = String(partnerData.phone || partnerData.phoneNormalized || "").trim();
  const parsedPhone = rawPhone ? parseIndiaMobile(rawPhone) : null;
  const e164 = parsedPhone?.ok ? parsedPhone.e164 : undefined;
  const displayName = String(partnerData.name || "").trim() || undefined;

  try {
    await adminAuth.getUser(partnerId);
    return;
  } catch {
    /* create Auth user with exact technician UID if it doesn't exist yet */
  }

  try {
    await adminAuth.createUser({
      uid: partnerId,
      ...(email ? { email } : {}),
      ...(e164 ? { phoneNumber: e164 } : {}),
      ...(displayName ? { displayName } : {}),
    });
  } catch (err) {
    const msg = String((err as Error)?.message || err);
    if (/already exists/i.test(msg)) {
      await adminAuth.createUser({ uid: partnerId }).catch(() => undefined);
    } else {
      throw err;
    }
  }
}

function hashPartnerOtp(partnerId: string, otp: string): string {
  const pepper = String(process.env.PARTNER_OTP_SECRET || "").trim();
  if (!pepper) {
    throw Object.assign(
      new Error("Partner OTP secret is not configured on the server"),
      { status: 503, code: "OTP_SECRET_MISSING" },
    );
  }
  return crypto.createHmac("sha256", pepper).update(`${partnerId}:${otp}`).digest("hex");
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
  } catch {
    return false;
  }
}

export async function sendPartnerLoginEmailOtp(
  db: Firestore,
  identifier: string,
): Promise<{ partnerId: string; maskedEmail: string; cooldownSeconds: number }> {
  const rec = await findTechnicianByIdentifier(db, identifier);
  if (!rec) {
    throw Object.assign(new Error("No partner account found for that phone or email."), {
      status: 404,
    });
  }
  const email = String(
    rec.data.email ||
      ((rec.data.kyc as { personal?: { email?: string } } | undefined)?.personal?.email ?? ""),
  )
    .trim()
    .toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(
      new Error("This partner account has no registered email for OTP delivery. Please contact support."),
      { status: 400 },
    );
  }

  const resendKey = String(process.env.RESEND_API_KEY || "").trim();
  if (!resendKey) {
    throw Object.assign(
      new Error("Email OTP delivery is not configured on the server yet. Please sign in with Password."),
      { status: 503 },
    );
  }

  const otpRef = db.doc(`partnerLoginOtps/${rec.id}`);
  const existing = await otpRef.get();
  const prev = existing.data() || {};
  const lastSentMs = Number(prev.sentAtMs || 0);
  const now = Date.now();
  const COOLDOWN_MS = 45_000;
  if (lastSentMs && now - lastSentMs < COOLDOWN_MS) {
    const remaining = Math.ceil((COOLDOWN_MS - (now - lastSentMs)) / 1000);
    throw Object.assign(new Error(`Please wait ${remaining}s before requesting a new OTP.`), {
      status: 429,
    });
  }

  const otp = String(crypto.randomInt(100000, 1000000));
  const otpHash = hashPartnerOtp(rec.id, otp);

  const fromEmail =
    String(process.env.RESEND_FROM_EMAIL || "").trim() ||
    "Repair Series <onboarding@resend.dev>";

  const mailCtrl = new AbortController();
  const mailTimer = setTimeout(() => mailCtrl.abort(), 10_000);
  const mailRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
    },
    signal: mailCtrl.signal,
    body: JSON.stringify({
      from: fromEmail,
      to: [email],
      subject: "Your Repair Series Partner Login OTP",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #E5E7EB; border-radius: 12px;">
          <h2 style="color: #C45508; margin: 0 0 12px;">Repair Series Partner Login</h2>
          <p style="color: #374151; font-size: 14px; line-height: 1.5;">
            Use the 6-digit verification code below to sign in to your Partner App:
          </p>
          <div style="background: #FFF7ED; border: 1px solid #FDBA74; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
            <span style="font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #9A4206;">${otp}</span>
          </div>
          <p style="color: #6B7280; font-size: 12px;">
            This OTP expires in 10 minutes. Never share this code with anyone.
          </p>
        </div>
      `,
    }),
  }).finally(() => clearTimeout(mailTimer));

  if (!mailRes.ok) {
    const errJson = (await mailRes.json().catch(() => ({}))) as { message?: string };
    throw Object.assign(
      new Error(errJson.message || "Could not send login OTP email. Please try Password sign in."),
      { status: 502 },
    );
  }

  await otpRef.set({
    partnerId: rec.id,
    otpHash,
    sentAtMs: now,
    expiresAtMs: now + 10 * 60 * 1000,
    attempts: 0,
    updatedAt: FieldValue.serverTimestamp(),
  });

  const [localPart, domainPart] = email.split("@");
  const maskedEmail = `${localPart.slice(0, 2)}***@${domainPart}`;
  return { partnerId: rec.id, maskedEmail, cooldownSeconds: 45 };
}

export async function verifyPartnerLoginEmailOtp(
  db: Firestore,
  adminAuth: Auth,
  identifier: string,
  otpInput: string,
): Promise<{ uid: string; customToken: string; partnerData: Record<string, unknown> }> {
  const cleanOtp = String(otpInput || "").replace(/\D/g, "");
  if (cleanOtp.length !== 6) {
    throw Object.assign(new Error("Enter the 6-digit OTP sent to your registered email."), {
      status: 400,
    });
  }

  const rec = await findTechnicianByIdentifier(db, identifier);
  if (!rec) {
    throw Object.assign(new Error("Partner account not found."), { status: 404 });
  }

  const otpRef = db.doc(`partnerLoginOtps/${rec.id}`);
  const actualHash = hashPartnerOtp(rec.id, cleanOtp);

  const txOutcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(otpRef);
    const data = snap.data();
    if (!snap.exists || !data?.otpHash) {
      return { status: 400, error: "No active OTP request found. Request a new code." };
    }

    const expiresAtMs = Number(data.expiresAtMs || 0);
    if (!expiresAtMs || Date.now() > expiresAtMs) {
      tx.delete(otpRef);
      return { status: 400, error: "This OTP has expired. Request a new code." };
    }

    const attempts = Number(data.attempts || 0);
    if (attempts >= 5) {
      return { status: 429, error: "Too many incorrect OTP attempts. Request a new code." };
    }

    const expectedHash = String(data.otpHash);
    if (!constantTimeHexEqual(expectedHash, actualHash)) {
      tx.update(otpRef, {
        attempts: attempts + 1,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { status: 400, error: "Invalid OTP. Please check your email and try again." };
    }

    tx.delete(otpRef);
    return { status: 200, error: "" };
  });

  if (txOutcome.status !== 200) {
    throw Object.assign(new Error(txOutcome.error), { status: txOutcome.status });
  }
  await ensurePartnerFirebaseUser(adminAuth, rec.id, rec.data);
  const customToken = await adminAuth.createCustomToken(rec.id);
  return { uid: rec.id, customToken, partnerData: rec.data };
}

export async function assertActivePartnerAccount(
  db: Firestore,
  caller: ApiCaller,
): Promise<Record<string, unknown> | null> {
  if (caller.role === "admin" || caller.role === "internal") return null;
  const snap = await db.doc(`technicians/${caller.uid}`).get();
  if (!snap.exists) {
    throw Object.assign(new Error("Partner profile not found"), { status: 403, code: "FORBIDDEN" });
  }
  const data = (snap.data() || {}) as Record<string, unknown>;
  if (!isPartnerAssignable(data)) {
    throw Object.assign(
      new Error("Partner account must be active and KYC-approved for job actions."),
      { status: 403, code: "PARTNER_NOT_ACTIVE" },
    );
  }
  return data;
}
