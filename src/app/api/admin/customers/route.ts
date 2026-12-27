import { NextResponse } from "next/server";
import { getRequiredAdmin, isOwner } from "@/lib/admin-access";
import { listCustomers, resetLegacyCustomerPassword } from "@/lib/db";

export async function GET(req: Request) {
  const admin = await getRequiredAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const query = new URL(req.url).searchParams.get("query") || "";
  return NextResponse.json({ customers: listCustomers(query) });
}

export async function PATCH(req: Request) {
  const admin = await getRequiredAdmin();
  if (!admin || !isOwner(admin)) return NextResponse.json({ error: "Owner access required." }, { status: 403 });
  const body = await req.json() as { customerId?: unknown; password?: unknown };
  if (!Number.isSafeInteger(body.customerId) || Number(body.customerId) < 1 || typeof body.password !== "string" || body.password.length < 12 || body.password.length > 128) {
    return NextResponse.json({ error: "A customer and a new password of 12 to 128 characters are required." }, { status: 400 });
  }
  if (!resetLegacyCustomerPassword(Number(body.customerId), body.password)) {
    return NextResponse.json({ error: "This account does not use the legacy default password or has already been reset." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
