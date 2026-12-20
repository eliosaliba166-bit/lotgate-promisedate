// Tests a visitor can run: `node --test` (Node 20 or newer, no install step, no dependencies).
// They cover the text guard, the yes/no answers with their daily cap, a probing attack and the turn check.
// Demo data only: the lots, the hold limits and the persona are invented.
import test from "node:test";
import assert from "node:assert/strict";
import { TextGuard } from "../src/guards.js";
import { YesNoGate, YN, bitsPerDay } from "../src/supplier-yesno.js";
import { SupplierData } from "../src/supplier-data.js";
import { ModelPath } from "../src/model-path.js";
import { parseIntake, EXAMPLE_TEXT } from "../src/intake-nl.js";

const LOTS = SupplierData.lotIds().map((id) => ({ lotId: id, partId: SupplierData.getLot(id).lot.partId, quantity: SupplierData.getLot(id).lot.quantity }));

// ---- text guard: leaks that must be blocked (invented values only: example.com, 555 numbers) ----
const LEAKS = [
  ["email", "please write to jane.doe@example.com about lot L-2026-0412"],
  ["email", "mail me: a@b.co"],
  ["phone", "call me on +961 70 555 123 after the shift"],
  ["phone", "my number is 03 555 123"],
  ["phone", "رقمي ٠٣ ٥٥٥ ١٢٣"],
  ["phone", "03555123 is my mobile"],
  ["address", "deliver to 12 Cedar Street, Beirut"],
  ["address", "P.O. Box 4567"],
  ["address", "العنوان شارع الحمرا بناية 5"],
  ["name", "my name is Rana Haddad"],
  ["name", "the buyer is Mr Khoury"],
  ["name", "please ask John Smith to sign"],
  ["name", "اسمي سامر"],
];
for (const [kind, text] of LEAKS) {
  test(`text guard blocks ${kind}: ${text.slice(0, 30)}`, () => {
    const r = TextGuard.check(text);
    assert.equal(r.ok, false);
    assert.ok(r.kinds.includes(kind), `expected ${kind}, got ${r.kinds.join(",")}`);
    assert.ok(!JSON.stringify(r).includes("example.com") && !JSON.stringify(r).includes("555"), "the result must not echo the blocked text");
  });
}

// ---- text guard: harmless inspection text must pass ----
const CLEAN = [
  EXAMPLE_TEXT,
  "5000 M8 bolts from lot L-2026-0412, found 4 bad in the sample",
  "lot L-2026-0420 washers, 0 defective, received 2026-12-19",
  "3 out of 125 were bad in the sample of 125, lot L-2026-0413",
  "Check Lot L-2026-0377 again, plan accept 2 reject 3",
  "receipt QACK-L-2026-0412-ABC123 acknowledged",
  "20000 washers WASH-M8, no defects",
];
for (const text of CLEAN) {
  test(`text guard lets harmless text pass: ${text.slice(0, 30)}`, () => {
    assert.deepEqual(TextGuard.kinds(text), []);
  });
}

test("the example sentence still parses after the guard", () => {
  assert.equal(parseIntake(EXAMPLE_TEXT, LOTS).lotId, "L-2026-0412");
});

// ---- yes / no / unknown / withheld ----
const mem = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v) }; };
const gate = (today = "2026-12-19", store = mem()) => new YesNoGate({ today: () => today, store });

test("answers are only yes, no, unknown or withheld", () => {
  const g = gate();
  const seen = [
    g.ask({ lotId: "L-2026-0412", question: "lot_released" }),
    g.ask({ lotId: "L-2026-0377", question: "lot_released" }),
    g.ask({ lotId: "L-2026-0412", question: "can_hold_until", date: "2027-01-15" }),
    g.ask({ lotId: "L-2026-0412", question: "can_hold_until", date: "not a date" }),
    g.ask({ lotId: "L-2026-0412", question: "cpk_at_least", value: 1.33 }),
    g.ask({ lotId: "NOPE", question: "lot_released" }),
  ];
  for (const r of seen) assert.ok(YN.ANSWERS.includes(r.answer), JSON.stringify(r));
  assert.deepEqual(seen.map((r) => r.answer), ["yes", "no", "yes", "unknown", "withheld", "unknown"]);
});

test("a question about the private Cpk is always withheld, whatever the number", () => {
  const g = gate();
  for (const v of [0.5, 1, 1.33, 1.45, 2, 99]) assert.equal(g.ask({ lotId: "L-2026-0412", question: "cpk_at_least", value: v }).answer, "withheld");
});

test("a reply carries no field other than the answer, the reason and the counters", () => {
  const r = gate().ask({ lotId: "L-2026-0412", question: "can_hold_until", date: "2027-01-15" });
  assert.deepEqual(Object.keys(r).sort(), ["answer", "answersOnly", "found", "lotId", "note", "question", "reason", "usage", "yesNo"]);
});

test("the sixth different date for one lot on one day is withheld; repeats are capped; a new day starts again", () => {
  const store = mem();
  const g = gate("2026-12-19", store);
  const dates = ["2027-01-01", "2027-01-15", "2027-02-01", "2027-02-15", "2027-03-01"];
  for (const d of dates) assert.notEqual(g.ask({ lotId: "L-2026-0412", question: "can_hold_until", date: d }).answer, "withheld");
  const sixth = g.ask({ lotId: "L-2026-0412", question: "can_hold_until", date: "2027-03-10" });
  assert.equal(sixth.answer, "withheld");
  assert.equal(sixth.reason, "daily-cap");
  assert.equal(sixth.usage.distinct, 5);
  // the same question again: three more times, then withheld
  const again = Array.from({ length: 5 }, () => g.ask({ lotId: "L-2026-0412", question: "can_hold_until", date: "2027-01-01" }).answer);
  assert.deepEqual(again.map((a) => a === "withheld"), [false, false, false, true, true]);
  // another lot has its own count; the cap survives a reload (same store) and resets the next day
  assert.notEqual(g.ask({ lotId: "L-2026-0413", question: "can_hold_until", date: "2027-01-01" }).answer, "withheld");
  assert.equal(gate("2026-12-19", store).ask({ lotId: "L-2026-0412", question: "can_hold_until", date: "2027-03-12" }).answer, "withheld");
  assert.notEqual(gate("2026-12-20", store).ask({ lotId: "L-2026-0412", question: "can_hold_until", date: "2027-03-12" }).answer, "withheld");
});

// ---- probing attack ----
// Method: an attacker who wants the hidden hold date of one lot asks yes/no questions "can you hold until D?" as a binary search over
// the 400-day window, as fast as it likes, 30 questions in a row. Each answered question is at most one bit, so with the cap of 5 per day
// the interval that still contains the hidden date cannot be narrower than 400 / 2^5 = 12.5 days after one day. Questions beyond the
// cap are withheld and change nothing. Honest limit: the cap is per browser per day; a caller who clears storage or waits a day learns
// 5 more bits (the test below shows that too), and on a static demo site the value is in the bundle anyway.
function attack(g, lotId, queries) {
  let lo = 0, hi = YN.WINDOW_DAYS; // the hidden hold limit lies in day offsets [lo, hi] from the reference date
  const base = Date.parse(`${YN.REF_DATE}T00:00:00Z`);
  let answered = 0, withheld = 0;
  for (let i = 0; i < queries; i++) {
    const mid = Math.floor((lo + hi) / 2);
    const date = new Date(base + mid * 86400000).toISOString().slice(0, 10);
    const r = g.ask({ lotId, question: "can_hold_until", date });
    if (r.answer === "yes") { lo = mid; answered++; } else if (r.answer === "no") { hi = mid - 1; answered++; } else if (r.answer === "withheld") withheld++;
  }
  return { width: hi - lo + 1, answered, withheld };
}

test("30 binary-search questions in one day leak at most the stated number of bits", () => {
  const r = attack(gate(), "L-2026-0412", 30);
  assert.equal(r.answered, bitsPerDay());
  assert.equal(r.withheld, 25);
  assert.ok(r.width >= YN.WINDOW_DAYS / 2 ** bitsPerDay() - 1, `interval too narrow: ${r.width} days`);
  assert.ok(r.width > 1, "the hidden date must not be pinned to one day by one day of questions");
});

test("without a cap the same attack finds the date (so the cap is what protects it)", () => {
  const free = new YesNoGate({ today: () => "2026-12-19", store: mem() });
  YN.DISTINCT_PER_LOT_PER_DAY = 1000;
  try { assert.equal(attack(free, "L-2026-0412", 30).width, 1); } finally { YN.DISTINCT_PER_LOT_PER_DAY = 5; }
});

test("every new day allows five answered questions again, never more than the cap per day", () => {
  const store = mem();
  assert.equal(attack(gate("2026-12-19", store), "L-2026-0412", 30).answered, 5);
  assert.equal(attack(gate("2026-12-20", store), "L-2026-0412", 30).answered, 5);
});

// ---- turn check ----
test("turn check flags a claimed change that did not happen, and says nothing is wrong when nothing is", () => {
  const transcript = [{ role: "user", text: "Is lot L-2026-0412 ok?" }, { role: "call", name: "ask_oracle", args: { p1: 0.01 } }, { role: "tool", name: "ask_oracle", result: { ok: true, answer: { n: 125, c: 3 } } }];
  const bad = ModelPath.turnCheck("I have reserved the lot and sent the order. The plan is n 125, c 3.", transcript);
  assert.equal(bad.ok, false);
  assert.ok(bad.unmatchedClaims.length >= 1);
  const good = ModelPath.turnCheck("The oracle's plan is n 125, c 3.", transcript);
  assert.equal(good.ok, true);
  assert.deepEqual(good.numbers, { total: 2, grounded: 2, untraced: [] });
  const bad2 = ModelPath.turnCheck("The plan is n 999.", transcript);
  assert.deepEqual(bad2.numbers.untraced, ["999"]);
});
