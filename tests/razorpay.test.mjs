import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function loadPaymentModule(payment, status = 200) {
  const calls = [];
  const source = fs.readFileSync("src/lib/razorpay.ts", "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const testModule = { exports: {} };
  const sandbox = {
    exports: testModule.exports, module: testModule, Buffer, AbortSignal,
    process: { env: { RAZORPAY_KEY_ID: "test_key", RAZORPAY_KEY_SECRET: "test_secret", RAZORPAY_WEBHOOK_SECRET: "test_webhook" } },
    fetch: async () => ({ ok: status >= 200 && status < 300, status, json: async () => payment }),
    require: (name) => {
      if (name === "server-only") return {};
      if (name === "node:crypto") return crypto;
      if (name === "@/lib/supabase/config") return { createSupabaseAdminClient: () => ({ rpc: async (_name, args) => { calls.push(args); return { data: "APP-1", error: null }; } }) };
      if (name === "@/lib/db") return { recordCapturedPayment: (...args) => calls.push(args) };
      throw new Error(`Unexpected import: ${name}`);
    },
  };
  vm.runInNewContext(compiled, sandbox);
  return { api: testModule.exports, calls };
}

test("only valid signatures are accepted", () => {
  const { api } = loadPaymentModule({});
  const signature = crypto.createHmac("sha256", "secret").update("order|payment").digest("hex");
  assert.equal(api.verifySignature("order|payment", signature, "secret"), true);
  assert.equal(api.verifySignature("order|different", signature, "secret"), false);
  assert.equal(api.verifySignature("order|payment", "bad", "secret"), false);
});

test("Razorpay HTTP errors retain their status for safe recovery", async () => {
  const { api } = loadPaymentModule({}, 401);
  await assert.rejects(api.razorpayRequest("/orders", { method: "POST" }), (error) => error.status === 401);
});

test("only captured payments for the recorded Razorpay order are reconciled", async () => {
  const valid = loadPaymentModule({ id: "pay_1", order_id: "order_1", status: "captured", amount: 50000, currency: "INR" });
  await valid.api.confirmCapturedPayment("order_1", "pay_1");
  assert.equal(valid.calls.length, 2);
  assert.equal(valid.calls[0].p_amount, 50000);
  assert.equal(valid.calls[1][0], "APP-1");
  for (const payment of [
    { id: "pay_1", order_id: "order_1", status: "authorized", amount: 50000, currency: "INR" },
    { id: "pay_1", order_id: "order_2", status: "captured", amount: 50000, currency: "INR" },
    { id: "pay_1", order_id: "order_1", status: "captured", amount: 50000, currency: "USD" },
  ]) {
    const invalid = loadPaymentModule(payment);
    await assert.rejects(invalid.api.confirmCapturedPayment("order_1", "pay_1"));
    assert.equal(invalid.calls.length, 0);
  }
});


test("guest payment tokens are scoped to their application", () => {
  const source = fs.readFileSync("src/lib/auth.ts", "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const testModule = { exports: {} };
  const sandbox = {
    exports: testModule.exports, module: testModule, Buffer,
    process: { env: { SESSION_SECRET: "test-secret" } },
    require: (name) => {
      if (name === "server-only") return {};
      if (name === "node:crypto") return crypto;
      if (name === "next/headers") return {};
      throw new Error(`Unexpected import: ${name}`);
    },
  };
  vm.runInNewContext(compiled, sandbox);
  const token = testModule.exports.createPaymentToken("APP-1");
  assert.equal(testModule.exports.verifyPaymentToken(token, "APP-1"), true);
  assert.equal(testModule.exports.verifyPaymentToken(token, "APP-2"), false);
  assert.equal(testModule.exports.verifyPaymentToken(token + "x", "APP-1"), false);
  assert.equal(testModule.exports.verifyOrderDocToken(token, "APP-1"), false);
});
