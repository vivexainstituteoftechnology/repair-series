import { FieldValue, type Firestore } from "firebase-admin/firestore";

/**
 * Projects ONLY non-sensitive public partner fields into `technicianPublicProfiles/{techId}`.
 * NEVER copy phone, email, Aadhaar, PAN, bank account, IFSC, UPI, GPS coordinates, DOB, or auditLog.
 */
export function buildTechnicianPublicProfile(
  techId: string,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const kyc = (data.kyc as Record<string, unknown> | undefined) || {};
  const personal = (kyc.personal as Record<string, unknown> | undefined) || {};
  const name = String(data.name || personal.legalName || "Service Partner").trim();
  const profileImage = String(
    data.profileImage || data.avatar || personal.profileImageUrl || "",
  ).trim();
  const categoryId = String(data.categoryId || "").trim();
  const categoryIds = Array.isArray(data.categoryIds)
    ? data.categoryIds.map((c) => String(c || "").trim()).filter(Boolean)
    : categoryId
      ? [categoryId]
      : [];

  return {
    id: techId,
    name,
    profileImage,
    avatar: profileImage,
    rating: Number.isFinite(Number(data.rating)) ? Number(data.rating) : 5.0,
    averageRating: Number.isFinite(Number(data.averageRating ?? data.rating))
      ? Number(data.averageRating ?? data.rating)
      : 5.0,
    ratingCount: Number.isFinite(Number(data.ratingCount ?? data.totalRatings))
      ? Math.max(0, Math.round(Number(data.ratingCount ?? data.totalRatings)))
      : 0,
    completedBookings: Number.isFinite(Number(data.completedBookings))
      ? Math.max(0, Math.round(Number(data.completedBookings)))
      : 0,
    verificationStatus: String(data.verificationStatus || data.status || "pending"),
    accountStatus: String(data.accountStatus || ""),
    status: String(data.status || "pending"),
    shiftStatus: String(data.shiftStatus || "Offline"),
    isOnline: Boolean(data.isOnline),
    suspended: Boolean(data.suspended),
    categoryId,
    categoryIds,
    city: String(data.city || "").trim(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

export async function syncTechnicianPublicProfile(
  db: Firestore,
  techId: string,
  data?: Record<string, unknown>,
): Promise<void> {
  const cleanId = String(techId || "").trim();
  if (!cleanId) return;
  const source =
    data || (((await db.doc(`technicians/${cleanId}`).get()).data() || {}) as Record<string, unknown>);
  await db
    .doc(`technicianPublicProfiles/${cleanId}`)
    .set(buildTechnicianPublicProfile(cleanId, source), { merge: true });
}
