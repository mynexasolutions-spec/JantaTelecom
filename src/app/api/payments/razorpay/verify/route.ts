import { NextResponse } from "next/server";
import { getCustomerSession, verifyPaymentToken } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/config";
import { confirmCapturedPayment, ownedOrder, paymentConfig, verifySignature } from "@/lib/razorpay";

export async function POST(req: Request) {
  try {
    const session = await getCustomerSession();
    const body = await req.json() as { orderId?: string; paymentToken?: string; razorpay_payment_id?: string; razorpay_signature?: string };
    const orderId = String(body.orderId || "");
    const order = ownedOrder(orderId, session?.customerId, verifyPaymentToken(body.paymentToken, orderId));
    const result = await createSupabaseAdminClient().from("razorpay_orders").select("razorpay_order_id").eq("application_order_id", order.orderId).single();
    const gatewayId = result.data?.razorpay_order_id as string | undefined;
    const paymentId = String(body.razorpay_payment_id || "");
    if (result.error || !gatewayId || !/^pay_[a-zA-Z0-9]+$/.test(paymentId) || !verifySignature(`${gatewayId}|${paymentId}`, String(body.razorpay_signature || ""), paymentConfig().secret)) return NextResponse.json({ error: "Invalid payment confirmation." }, { status: 400 });
    await confirmCapturedPayment(gatewayId, paymentId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[razorpay] verification failed", error);
    return NextResponse.json({ error: "Payment confirmation is pending. Check your order or contact support before paying again." }, { status: 500 });
  }
}
