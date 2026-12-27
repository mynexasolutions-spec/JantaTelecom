import { NextResponse } from "next/server";
import { getCustomerSession, verifyPaymentToken } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/config";
import { confirmCapturedPayment, ownedOrder, paymentConfig, RazorpayHttpError, razorpayRequest } from "@/lib/razorpay";

export async function POST(req: Request) {
  try {
    const session = await getCustomerSession();
    const body = await req.json() as { orderId?: string; paymentToken?: string };
    const orderId = String(body.orderId || "");
    const order = ownedOrder(orderId, session?.customerId, verifyPaymentToken(body.paymentToken, orderId));
    if (order.paymentStatus === "PAID") return NextResponse.json({ error: "This application is already paid." }, { status: 409 });
    const amount = Math.round(order.feeAmount * 100);
    if (!Number.isSafeInteger(amount) || amount < 100 || Math.abs(amount - order.feeAmount * 100) > 0.000001) return NextResponse.json({ error: "This service does not have a valid payable price. Contact support." }, { status: 400 });
    const { key } = paymentConfig();
    const db = createSupabaseAdminClient();
    const application = await db.from("service_applications").select("order_id,fee_amount,payment_status").eq("order_id", order.orderId).single();
    if (application.error || !application.data || Number(application.data.fee_amount) !== order.feeAmount) throw new Error("Application is not ready for payment. Contact support.");
    if (application.data.payment_status === "PAID") {
      const paid = await db.from("razorpay_orders").select("razorpay_order_id,razorpay_payment_id,status").eq("application_order_id", order.orderId).single();
      if (paid.error || paid.data?.status !== "paid" || !paid.data.razorpay_order_id || !paid.data.razorpay_payment_id) throw new Error("Payment is being reconciled. Contact support.");
      await confirmCapturedPayment(paid.data.razorpay_order_id as string, paid.data.razorpay_payment_id as string);
      return NextResponse.json({ error: "Payment is already confirmed. Refresh your application." }, { status: 409 });
    }
    if (application.data.payment_status !== "PENDING") throw new Error("Application is not ready for payment. Contact support.");
    const reserve = await db.from("razorpay_orders").insert({ application_order_id: order.orderId, amount_paise: amount }).select().single();
    let gatewayId: string;
    if (reserve.error) {
      if (reserve.error.code !== "23505") throw new Error("Unable to reserve payment order.");
      const existing = await db.from("razorpay_orders").select("razorpay_order_id,status,amount_paise").eq("application_order_id", order.orderId).single();
      if (existing.error || !existing.data || Number(existing.data.amount_paise) !== amount || existing.data.status !== "created" || !existing.data.razorpay_order_id) throw new Error("Payment is being reconciled. Contact support before retrying.");
      gatewayId = existing.data.razorpay_order_id as string;
      const payments = await razorpayRequest(`/orders/${encodeURIComponent(gatewayId)}/payments`, { method: "GET" });
      if (!Array.isArray(payments.items)) throw new Error("Unable to check existing payment attempts.");
      for (const payment of payments.items as Array<{ id?: string; status?: string }>) {
        if (payment.status === "captured" && payment.id) {
          await confirmCapturedPayment(gatewayId, payment.id);
          return NextResponse.json({ error: "Payment is already confirmed. Refresh your application." }, { status: 409 });
        }
        if (payment.status === "authorized") throw new Error("Your payment is being processed. Please wait before retrying.");
      }
    } else {
      let gateway: Record<string, unknown>;
      try {
        gateway = await razorpayRequest("/orders", { method: "POST", body: JSON.stringify({ amount, currency: "INR", receipt: order.orderId }) });
      } catch (error) {
        if (error instanceof RazorpayHttpError && (error.status === 401 || error.status === 403)) {
          const released = await db.from("razorpay_orders").delete().eq("application_order_id", order.orderId).eq("status", "creating");
          if (released.error) throw new Error("Unable to release the payment reservation. Contact support.");
        }
        throw error;
      }
      if (typeof gateway.id !== "string" || gateway.amount !== amount || gateway.currency !== "INR") throw new Error("Razorpay returned an invalid order.");
      gatewayId = gateway.id;
      const saved = await db.from("razorpay_orders").update({ razorpay_order_id: gatewayId, status: "created", updated_at: new Date().toISOString() }).eq("application_order_id", order.orderId).eq("status", "creating");
      if (saved.error) throw new Error("Payment order could not be saved. Contact support.");
    }
    return NextResponse.json({ key, amount, currency: "INR", gatewayOrderId: gatewayId, orderId: order.orderId });
  } catch (error) {
    console.error("[razorpay] create order failed", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to start payment." }, { status: 500 });
  }
}
