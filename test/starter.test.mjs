import test from "node:test";
import assert from "node:assert/strict";
import { ExampleDesk } from "../example/flow.js";
import { EgressGuard, CallCaps, Ledger, StaleGuard } from "../src/guards.js";
import { ConsentLog } from "../src/consent-log.js";
import { Receipt } from "../src/receipt.js";
import { requestOnce } from "../src/bridge.js";

const sent = [];
class Fake {
  async connect(rw) { assert.equal(rw, false); }
  async request(_k, { args }) { sent.push(args); return { pallet: args.pallet, tempBand: Fake.band, unitCost: 9, notes: "x" }; }
  dispose() {}
}
Fake.band = "cold";
const allow = async () => "allow";
const decline = async () => "decline";

test("allow: answers-only, receipt verifies, tamper fails", async () => {
  sent.length = 0;
  const d = new ExampleDesk({ ask: allow, Client: Fake });
  const r = await d.decide("P-1");
  assert.equal(r.verdict, "SHIP");
  assert.equal(r.withheldFields, 2, "unitCost and notes dropped before display and receipt");
  assert.equal(JSON.stringify(r).includes("unitCost"), false);
  assert.equal((await Receipt.verify(r.receipt)).ok, true);
  const bad = JSON.parse(JSON.stringify(r.receipt)); bad.result.verdict = "HOLD";
  assert.equal((await Receipt.verify(bad)).ok, false);
});

test("decline: nothing sent, HOLD, logged as decline", async () => {
  sent.length = 0;
  const d = new ExampleDesk({ ask: decline, Client: Fake });
  const r = await d.decide("P-1");
  assert.equal(r.verdict, "HOLD");
  assert.equal(sent.length, 0);
  assert.equal(d.log.entries[0].decision, "decline");
});

test("egress guard blocks a private field before the card is even shown", async () => {
  let asked = 0;
  const d = new ExampleDesk({ ask: async () => { asked++; return "allow"; }, Client: Fake });
  await assert.rejects(d.gated("cold-store", "get_storage_answers", { pallet: "P-1", customer: "x" }), /private field/);
  assert.equal(asked, 0);
  assert.equal(d.guards.blocked.length, 1);
});

test("daily cap refuses the call after the limit", async () => {
  const d = new ExampleDesk({ ask: allow, Client: Fake, caps: new CallCaps({ perPeer: 2, perTopic: 5, today: () => "2026-01-01" }) });
  await d.decide("P-1"); await d.decide("P-2");
  const third = await d.decide("P-3");
  assert.equal(third.verdict, "HOLD");
  assert.match(third.reason, /Daily call cap/);
});

test("wrong partner answer gives HOLD, warm gives HOLD", async () => {
  Fake.band = "boiling";
  assert.equal((await new ExampleDesk({ ask: allow, Client: Fake }).decide("P-1")).verdict, "HOLD");
  Fake.band = "warm";
  assert.equal((await new ExampleDesk({ ask: allow, Client: Fake }).decide("P-1")).verdict, "HOLD");
  Fake.band = "cold";
});

test("pieces: egress emails and secrets, ledger refuses email, stale guard, consent log", () => {
  const g = new EgressGuard({ keys: ["Unit-Cost"], secrets: ["s3cr3t"] });
  assert.equal(g.scan({ unit_cost: 1 }).length, 1);
  assert.equal(g.scan({ a: "mail me a@b.co" }).length, 1);
  assert.equal(g.scan({ a: "has s3cr3t inside" }).length, 1);
  assert.equal(g.scan({ a: "fine" }).length, 0);
  const l = new Ledger({ log: new ConsentLog() });
  assert.throws(() => l.add("k", "a@b.co"));
  const fp = StaleGuard.fingerprint({ b: 1, a: 2 });
  assert.equal(StaleGuard.check(fp, { a: 2, b: 1 }).ok, true);
  assert.equal(StaleGuard.check(fp, { a: 3, b: 1 }).ok, false);
  assert.throws(() => new ConsentLog().record({ peer: "p", host: "h", request: "x@y.com", decision: "allow" }));
});

test("bridge helper needs a client and always disposes", async () => {
  await assert.rejects(requestOnce({ bridgeUrl: "u", name: "n", args: {} }), /Client/);
  let disposed = false;
  class C { async connect() {} async request() { throw new Error("boom"); } dispose() { disposed = true; } }
  await assert.rejects(requestOnce({ bridgeUrl: "u", name: "n", args: {}, Client: C }), /boom/);
  assert.equal(disposed, true);
});
