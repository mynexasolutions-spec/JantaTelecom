import { NextResponse } from "next/server";
import { confirmCapturedPayment, paymentConfig, verifySignature } from "@/lib/razorpay";

export async function POST(req: Request) {
  try {
    const raw = await req.text();
    if (!verifySignature(raw, req.headers.get("x-razorpay-signature") || "", paymentConfig().webhookSecret)) return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
    const body = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string } } } };
    if (body.event !== "payment.captured") return NextResponse.json({ ok: true });
    const payment = body.payload?.payment?.entity;
    if (!payment?.id || !payment.order_id) return NextResponse.json({ error: "Missing payment details." }, { status: 400 });
    await confirmCapturedPayment(payment.order_id, payment.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[razorpay] webhook failed", error);
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
