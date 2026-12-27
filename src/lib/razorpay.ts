import "server-only";
import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/config";
import { getOrderByOrderId, getServiceOrderByOrderId, recordCapturedPayment } from "@/lib/db";

export class RazorpayHttpError extends Error {
  constructor(readonly status: number) {
    super(`Razorpay request failed (${status}).`);
  }
}

export function paymentConfig() {
  const key = process.env.RAZORPAY_KEY_ID?.trim();
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!key || !secret || !webhookSecret) throw new Error("Razorpay keys and webhook secret must be configured.");
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) throw new Error("Payments require a persistent single-server deployment; serverless SQLite is not supported.");
  return { key, secret, webhookSecret };
}

export function verifySignature(body: string, signature: string, secret: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac("sha256", secret).update(body).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"));
}

export async function razorpayRequest(path: string, init: RequestInit): Promise<Record<string, unknown>> {
  const { key, secret } = paymentConfig();
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    ...init, headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`, "Content-Type": "application/json" },
    cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new RazorpayHttpError(response.status);
  return await response.json() as Record<string, unknown>;
}

export function ownedOrder(orderId: string, customerId: number | undefined, guestAuthorized = false) {
  const order = getOrderByOrderId(orderId) || getServiceOrderByOrderId(orderId);
  if (!order || (!guestAuthorized && order.customerId !== customerId)) throw new Error("Application not found.");
  return order;
}

export async function confirmCapturedPayment(gatewayOrderId: string, paymentId: string): Promise<void> {
  const payment = await razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`, { method: "GET" });
  if (payment.id !== paymentId || payment.order_id !== gatewayOrderId || payment.status !== "captured" || typeof payment.amount !== "number" || payment.currency !== "INR") {
    throw new Error("Payment has not been captured for this order.");
  }
  const supabase = createSupabaseAdminClient();
  const result = await supabase.rpc("confirm_razorpay_payment", { p_gateway_order_id: gatewayOrderId, p_payment_id: paymentId, p_amount: payment.amount, p_currency: payment.currency });
  if (result.error || typeof result.data !== "string") throw new Error("Could not reconcile the Razorpay payment in Supabase.");
  recordCapturedPayment(result.data, paymentId);
}
