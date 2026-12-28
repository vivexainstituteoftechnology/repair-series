import { getAdminDb } from "@/lib/firebase/admin";
import { hasAdminRole, type ApiCaller } from "@/lib/server/auth";
import { assertAdminPanelCaller } from "@/lib/server/adminAccess";

const WALL_PANEL_MANAGER_ROLES = [
  "superAdmin",
  "bookingManager",
  "wallPanelManager",
  "serviceManager",
];

const WALL_PANEL_ASSIGNMENT_OVERRIDE_ROLES = [
  "superAdmin",
  "bookingManager",
  "wallPanelManager",
];

export async function assertWallPanelManager(caller: ApiCaller): Promise<void> {
  if (caller.role === "internal") return;
  if (caller.role === "admin" && caller.adminRole) {
    if (hasAdminRole(caller, WALL_PANEL_MANAGER_ROLES)) return;
    throw Object.assign(new Error("Wall Panel manager access required"), { status: 403, code: "FORBIDDEN" });
  }
  const db = getAdminDb();
  const snap = await db.doc(`adminUsers/${caller.uid}`).get();
  const role = String(snap.data()?.role || "");
  const ok =
    snap.exists &&
    String(snap.data()?.status || "") === "active" &&
    WALL_PANEL_MANAGER_ROLES.includes(role);
  if (!ok) throw Object.assign(new Error("Wall Panel manager access required"), { status: 403 });
}

export async function assertWallPanelEmployee(caller: ApiCaller): Promise<{ employeeId: string; name: string }> {
  const db = getAdminDb();
  const empSnap = await db.doc(`wallPanelEmployees/${caller.uid}`).get();
  if (empSnap.exists && empSnap.data()?.active !== false) {
    return {
      employeeId: caller.uid,
      name: String(empSnap.data()?.name || "Employee"),
    };
  }
  await assertAdminPanelCaller(caller, [...WALL_PANEL_ASSIGNMENT_OVERRIDE_ROLES, "wallPanelEmployee"]);
  return { employeeId: caller.uid, name: "Admin" };
}

export async function assertAssignedWallPanelEmployee(
  caller: ApiCaller,
  assignedEmployeeId: string,
): Promise<void> {
  const { employeeId } = await assertWallPanelEmployee(caller);
  if (caller.role === "internal") return;
  if (caller.role === "admin" && caller.adminRole && hasAdminRole(caller, WALL_PANEL_ASSIGNMENT_OVERRIDE_ROLES)) {
    return;
  }
  const db = getAdminDb();
  const adminSnap = await db.doc(`adminUsers/${caller.uid}`).get();
  const isManager =
    adminSnap.exists &&
    String(adminSnap.data()?.status || "") === "active" &&
    WALL_PANEL_ASSIGNMENT_OVERRIDE_ROLES.includes(String(adminSnap.data()?.role || ""));
  if (isManager) return;
  if (String(assignedEmployeeId || "") !== employeeId) {
    throw Object.assign(new Error("Not assigned to this booking"), { status: 403, code: "FORBIDDEN" });
  }
}

export function assertCustomerOwnsWallPanelBooking(caller: ApiCaller, customerId: string): void {
  if (caller.uid !== String(customerId || "")) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
}
