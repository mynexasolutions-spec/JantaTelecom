import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { canAccessBranch, isOwner } from "@/lib/admin-access";
import { getAdminMetrics, listAllOrders, listWhatsAppLogs } from "@/lib/db";

export async function GET(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "ALL";
  const serviceType = searchParams.get("serviceType") || "ALL";
  const query = searchParams.get("query") || "";

  const orders = listAllOrders({ status, serviceType, query }).filter((order) => canAccessBranch(admin, order.branchId));
  const metrics = getAdminMetrics();
  const orderIds = new Set(orders.map((order) => order.orderId));
  const whatsappLogs = isOwner(admin) || admin.branchId === "ALL" ? listWhatsAppLogs() : listWhatsAppLogs().filter((log) => orderIds.has(log.orderId));

  return NextResponse.json({ metrics, orders, whatsappLogs });
}
