import "server-only";

import { getAdminSession, type AdminSessionPayload } from "./auth";

export async function getRequiredAdmin(): Promise<AdminSessionPayload | null> {
  const admin = await getAdminSession();
  if (!admin) return null;
  return admin;
}

export function isOwner(admin: AdminSessionPayload): boolean {
  return admin.role === "OWNER" || admin.role === "admin";
}


export function canAccessBranch(admin: AdminSessionPayload | null, branchId: string | null | undefined): boolean {
  return Boolean(admin && (isOwner(admin) || admin.branchId === "ALL" || (admin.branchId && admin.branchId === (branchId || "WADALA_WEST"))));
}
