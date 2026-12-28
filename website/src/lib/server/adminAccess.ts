import { getAdminDb } from "@/lib/firebase/admin";
import { hasAdminRole, type ApiCaller } from "@/lib/server/auth";

const DEFAULT_ADMIN_PANEL_ROLES = [
  "superAdmin",
  "technicianManager",
  "bookingManager",
];

/** Active admin panel user restricted to explicitly allowed `adminUsers.role` values. */
export async function assertAdminPanelCaller(
  caller: ApiCaller,
  allowedRoles: string[] = DEFAULT_ADMIN_PANEL_ROLES,
): Promise<void> {
  if (caller.role === "internal") return;
  if (caller.role === "admin" && caller.adminRole) {
    if (hasAdminRole(caller, allowedRoles)) return;
    throw Object.assign(new Error("Insufficient admin role"), { status: 403, code: "FORBIDDEN" });
  }
  const db = getAdminDb();
  const snap = await db.doc(`adminUsers/${caller.uid}`).get();
  const role = String(snap.data()?.role || "").toLowerCase();
  const allowed = allowedRoles.map((r) => r.toLowerCase());
  const ok =
    snap.exists &&
    String(snap.data()?.status || "") === "active" &&
    (role === "superadmin" || allowed.includes(role));
  if (!ok) throw Object.assign(new Error("Admin only"), { status: 403, code: "FORBIDDEN" });
}
