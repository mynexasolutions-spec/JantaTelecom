"use client";
import { useState } from "react";

type CheckoutResult = { razorpay_payment_id: string; razorpay_signature: string };
type CheckoutOptions = { key: string; amount: number; currency: string; order_id: string; name: string; handler: (result: CheckoutResult) => void; modal: { ondismiss: () => void } };
declare global { interface Window { Razorpay?: new (options: CheckoutOptions) => { open: () => void } } }

export function RazorpayButton({ orderId, onPaid, paymentToken }: { orderId: string; onPaid: () => void; paymentToken?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function pay() {
    setBusy(true);
    setError("");
    try {
      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("Could not load Razorpay Checkout."));
          document.head.appendChild(script);
        });
      }
      const response = await fetch("/api/payments/razorpay/order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, paymentToken }) });
      const data = await response.json() as { key: string; amount: number; currency: string; gatewayOrderId: string; error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to start payment.");
      const Razorpay = window.Razorpay;
      if (!Razorpay) throw new Error("Could not load Razorpay Checkout.");
      const checkout = new Razorpay({ key: data.key, amount: data.amount, currency: data.currency, order_id: data.gatewayOrderId, name: "Janta Telecom", modal: { ondismiss: () => setBusy(false) }, handler: (result) => {
        void (async () => {
          try {
            const verification = await fetch("/api/payments/razorpay/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, paymentToken, ...result }) });
            const details = await verification.json() as { error?: string };
            if (!verification.ok) throw new Error(details.error || "Payment confirmation is pending.");
            onPaid();
          } catch (err) { setError(err instanceof Error ? err.message : "Payment confirmation is pending."); }
          finally { setBusy(false); }
        })();
      } });
      checkout.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start payment.");
      setBusy(false);
    }
  }
  return <div className="space-y-2"><button type="button" disabled={busy} onClick={() => void pay()} className="rounded-full bg-[#0b6e3b] px-6 py-3 text-sm font-bold text-white disabled:opacity-60">{busy ? "Opening payment…" : "Pay securely with Razorpay"}</button>{error && <p role="alert" className="text-sm text-red-700">{error}</p>}</div>;
}
