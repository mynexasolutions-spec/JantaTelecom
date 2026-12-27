import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { canAccessBranch, isOwner } from "@/lib/admin-access";
import {
  getCombinedAdminMetrics,
  listAllOrders,
  listAllServiceOrders,
  listBranches,
  listServiceCatalog,
  listStaffUsers,
  listSupportTickets,
  listWhatsAppLogs,
} from "@/lib/db";

export async function GET(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "ALL";
  const moduleSlug = searchParams.get("moduleSlug") || "ALL";
  const branchParam = searchParams.get("branchId") || "ALL";
  const query = searchParams.get("query") || "";

  // Branch staff only see their branch unless Owner or branchId === 'ALL'
  const effectiveBranch =
    admin.role === "STAFF" && admin.branchId && admin.branchId !== "ALL"
      ? admin.branchId
      : branchParam;

  const panOrders = listAllOrders({
    status: status === "COMPLETED" ? "SLIP_READY" : status,
    query,
  }).filter((o) => (effectiveBranch === "ALL" || (o.branchId || "WADALA_WEST") === effectiveBranch) && canAccessBranch(admin, o.branchId));

  const serviceOrders = listAllServiceOrders({
    moduleSlug,
    branchId: effectiveBranch,
    status,
    query,
  }).filter((order) => canAccessBranch(admin, order.branchId));

  const unrestricted = isOwner(admin) || admin.branchId === "ALL";
  const orderIds = new Set([...panOrders, ...serviceOrders].map((order) => order.orderId));

  return NextResponse.json({
    admin,
    metrics: getCombinedAdminMetrics(),
    panOrders,
    serviceOrders,
    branches: listBranches(),
    staff: listStaffUsers().filter((member) => unrestricted || member.branchId === admin.branchId),
    catalog: listServiceCatalog(true),
    whatsappLogs: listWhatsAppLogs().filter((log) => unrestricted || orderIds.has(log.orderId)),
    tickets: unrestricted ? listSupportTickets() : [],
  });
}
