import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

function loadModule(filename, dependencies, extra = "") {
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const testModule = { exports: {} };
  vm.runInNewContext(compiled + extra, {
    exports: testModule.exports, module: testModule, Buffer, Request, Response, URL,
    require: (name) => {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return testModule.exports;
}

test("public tracking does not expose private notes or event details", async () => {
  const order = { orderId: "TEST-ORDER", customerId: 1, mobile: "9000000001", applicantName: "Test Applicant", status: "REJECTED", adminNotes: "private note" };
  const api = loadModule("src/app/api/orders/track/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/auth": { getCustomerSession: async () => null },
    "@/lib/db": {
      getOrderByOrderId: () => null,
      getServiceOrderByOrderId: () => order,
      getOrderEvents: () => [{ id: 1, title: "Status updated", description: "private note", actor: "private staff" }],
    },
  });
  const result = await api.GET(new Request("http://localhost/api/orders/track?orderId=TEST-ORDER"));
  const body = await result.json();
  assert.equal(result.status, 200);
  assert.equal(body.tracking.adminNotes, null);
  assert.equal(body.tracking.mobileHint, "Hidden");
  assert.equal(body.tracking.events[0].description, "");
  assert.equal(body.tracking.events[0].actor, "");
});

test("document validation rejects files with mismatched content or extension", async () => {
  const api = loadModule("src/lib/storage.ts", {
    "node:fs": fs,
    "node:path": path,
    "node:crypto": crypto,
    "./runtime-paths": { getStorageRoot: () => "unused" },
  }, "\nexports.checkDocument = validatedDocumentBytes;");
  const pdf = new File(["%PDF-1.4 test"], "test.pdf", { type: "application/pdf" });
  const disguised = new File(["not a PDF"], "test.pdf", { type: "application/pdf" });
  const wrongExtension = new File(["%PDF-1.4 test"], "test.png", { type: "application/pdf" });
  assert.ok(await api.checkDocument(pdf, true));
  await assert.rejects(api.checkDocument(disguised, true), /File contents must match/);
  await assert.rejects(api.checkDocument(wrongExtension, false), /File contents must match/);
});

test("new tracking IDs are unique and fit Razorpay receipt limits", () => {
  const api = loadModule("src/lib/db.ts", {
    "node:fs": fs,
    "node:path": path,
    "node:crypto": crypto,
    "node:sqlite": {},
    "./auth": {},
    "./modules": {},
    "./runtime-paths": { getDataDir: () => "unused" },
  });
  const ids = new Set();
  for (let i = 0; i < 1000; i++) {
    for (const id of [api.generateNextOrderId(), api.generateNextServiceOrderId("voter-id")]) {
      assert.ok(id.length <= 40);
      assert.match(id, /^JT-[A-Z]{3}-\d{4}-[A-F0-9]{24}$/);
      assert.equal(ids.has(id), false);
      ids.add(id);
    }
  }
});

test("branch staff can access only applications assigned to their branch", () => {
  const api = loadModule("src/lib/admin-access.ts", { "server-only": {}, "./auth": {} });
  const staff = { role: "STAFF", branchId: "WADALA_WEST" };
  assert.equal(api.canAccessBranch(staff, "WADALA_WEST"), true);
  assert.equal(api.canAccessBranch(staff, "WADALA_EAST"), false);
  assert.equal(api.canAccessBranch({ role: "OWNER" }, "WADALA_EAST"), true);
  assert.equal(api.canAccessBranch(null, "WADALA_WEST"), false);
});
