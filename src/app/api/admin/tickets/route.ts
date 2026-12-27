import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/auth";
import { isOwner } from "@/lib/admin-access";
import { listSupportTickets, updateSupportTicket } from "@/lib/db";

export async function GET() {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isOwner(admin) && admin.branchId !== "ALL") return NextResponse.json({ error: "Owner access required for unassigned tickets." }, { status: 403 });
  return NextResponse.json({ tickets: listSupportTickets() });
}

export async function PATCH(req: Request) {
  const admin = await getAdminSession();
  if (!admin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isOwner(admin) && admin.branchId !== "ALL") return NextResponse.json({ error: "Owner access required for unassigned tickets." }, { status: 403 });
  const body = (await req.json()) as {
    id?: number;
    status?: "OPEN" | "IN_PROGRESS" | "RESOLVED";
    adminReply?: string;
  };
  if (!body.id) {
    return NextResponse.json({ error: "Ticket ID required." }, { status: 400 });
  }
  updateSupportTicket(body.id, {
    status: body.status,
    adminReply: body.adminReply,
  });
  return NextResponse.json({ tickets: listSupportTickets() });
}
