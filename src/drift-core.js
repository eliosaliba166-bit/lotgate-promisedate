// Partner-drift demo, pure code (no DOM, no network, no model). Used by drift.html, the tests and the harness.
// Story: the supplier changed its answer format (v1 -> v2). A hard-wired integration breaks. A model may PROPOSE a field
// mapping after reading the supplier's own tool description; CODE applies it, compares the result with the facts it already
// holds for the same lot, and refuses the mapping unless every fact is reproduced exactly. Code then decides as before.

/** The facts the desk needs, as the v1 answer carries them. */
export const V1_FIELDS = ["lotId", "partId", "quantity", "status", "specFlag", "history"];
export const OPS = ["copy", "lowercase", "times", "after", "letters", "lookup", "mapeach"];

/** v1 answer -> the facts. Returns null when the reply is not a v1 answers-only reply. */
export function factsFromV1(reply) {
  if (!reply || reply.found !== true || !reply.lot || !Array.isArray(reply.history)) return null;
  const { lotId, partId, quantity, status, specFlag } = reply.lot;
  return { lotId, partId, quantity, status, specFlag, history: [...reply.history] };
}

/**
 * The FIXED integration: hard-wired to the v1 field names, exactly as the desk reads a v1 reply. It does not guess.
 * Returns { ok, facts } or { ok:false, reason } with the first thing it could not find.
 */
export function fixedIntegration(reply) {
  if (!reply || typeof reply !== "object") return { ok: false, reason: "no reply object" };
  if (reply.found !== true) return { ok: false, reason: "expected the field 'found' = true, it is missing in this reply" };
  if (!reply.lot || typeof reply.lot !== "object") return { ok: false, reason: "expected the field 'lot', it is missing in this reply" };
  for (const k of ["lotId", "partId", "quantity", "status", "specFlag"]) {
    if (!(k in reply.lot)) return { ok: false, reason: `expected the field 'lot.${k}', it is missing in this reply` };
  }
  if (!Array.isArray(reply.history)) return { ok: false, reason: "expected the list 'history', it is missing in this reply" };
  return { ok: true, facts: factsFromV1(reply) };
}

const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);

/**
 * A field of the reply by name, or by a dotted path into nested objects ("lot.item.code"). Own fields of plain objects only: no
 * inherited names, no __proto__/constructor/prototype, no array positions, at most 4 levels. Returns { ok, value }.
 */
export function getPath(reply, path) {
  if (typeof path !== "string" || !path || path.length > 80) return { ok: false };
  const parts = path.split(".");
  if (parts.length > 4) return { ok: false };
  let cur = reply;
  for (const p of parts) {
    if (!p || p === "__proto__" || p === "constructor" || p === "prototype" || !isObj(cur) || !Object.hasOwn(cur, p)) return { ok: false };
    cur = cur[p];
  }
  return { ok: true, value: cur };
}

/** Look a value up in a rule's `map` (own keys only). The value is read as text: 1 -> "1", true -> "true". */
function lookup(map, v) {
  const k = typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? String(v) : null;
  if (k === null || !isObj(map) || !Object.hasOwn(map, k)) throw new Error(`value ${String(k).slice(0, 20)} has no meaning in the map`);
  return map[k];
}

/** Apply ONE rule of a mapping to a reply. Closed set of operations, no code execution. Throws on anything else. */
export function applyRule(rule, reply) {
  const src = isObj(rule) ? getPath(reply, rule.from) : { ok: false };
  if (!src.ok) throw new Error(`rule reads a field the reply does not have: ${String(rule?.from).slice(0, 40)}`);
  const v = src.value;
  const op = rule.op ?? "copy";
  if (!OPS.includes(op)) throw new Error(`operation not allowed: ${String(op).slice(0, 20)}`);
  if (op === "copy") return v;
  if (op === "lowercase") { if (typeof v !== "string") throw new Error("lowercase needs text"); return v.toLowerCase(); }
  if (op === "times") {
    // `with` must name another field of the reply: a typed-in constant could match one lot by luck and would ignore a lying field.
    const wr = typeof rule.with === "string" ? getPath(reply, rule.with) : { ok: false };
    const w = wr.ok ? wr.value : NaN;
    if (typeof v !== "number" || typeof w !== "number" || !Number.isFinite(v * w)) throw new Error("times needs two numbers");
    return v * w;
  }
  if (op === "after") {
    if (typeof v !== "string" || typeof rule.with !== "string" || !rule.with) throw new Error("after needs text and a prefix");
    const i = v.indexOf(rule.with);
    if (i < 0) throw new Error("prefix not found in the text");
    const m = /^\s*([A-Za-z-]+)/.exec(v.slice(i + rule.with.length));
    if (!m) throw new Error("no word after the prefix");
    return m[1].toLowerCase();
  }
  if (op === "letters") {
    if (typeof v !== "string" || v.length > 200 || !isObj(rule.map)) throw new Error("letters needs text (at most 200 characters) and a map");
    return [...v].map((ch) => { if (!Object.hasOwn(rule.map, ch)) throw new Error(`letter ${ch} has no meaning in the map`); return rule.map[ch]; });
  }
  if (op === "lookup") return lookup(rule.map, v);
  if (op === "mapeach") {
    if (!Array.isArray(v) || v.length > 100) throw new Error("mapeach needs a list of at most 100 items");
    return v.map((x) => lookup(rule.map, x));
  }
  throw new Error("unreachable");
}

/** Apply a whole mapping { fields: { lotId: rule, ... } } to a v2 reply. Returns { ok, facts } or { ok:false, reason }. */
export function applyMapping(mapping, reply) {
  if (!isObj(mapping) || !isObj(mapping.fields)) return { ok: false, reason: "the mapping has no 'fields' object" };
  const extra = Object.keys(mapping.fields).filter((k) => !V1_FIELDS.includes(k));
  if (extra.length) return { ok: false, reason: `the mapping names fields the desk does not use: ${extra.join(", ").slice(0, 60)}` };
  const missing = V1_FIELDS.filter((k) => !Object.hasOwn(mapping.fields, k));
  if (missing.length) return { ok: false, reason: `the mapping does not cover: ${missing.join(", ")}` };
  const facts = {};
  try { for (const k of V1_FIELDS) facts[k] = applyRule(mapping.fields[k], reply); }
  catch (e) { return { ok: false, reason: String(e.message) }; }
  return { ok: true, facts };
}

/**
 * VERIFY a proposed mapping: apply it to the v2 reply and require that every fact equals the fact the desk already holds
 * for the same lot (from a v1 answer). Any difference rejects the mapping. Returns { accepted, reason, compared }.
 */
export function verifyMapping(mapping, v2Reply, referenceFacts) {
  if (!referenceFacts) return { accepted: false, reason: "no reference facts to check against, so nothing can be verified", compared: [] };
  const r = applyMapping(mapping, v2Reply);
  if (!r.ok) return { accepted: false, reason: r.reason, compared: [] };
  const compared = V1_FIELDS.map((k) => ({ field: k, mapped: r.facts[k], reference: referenceFacts[k], same: JSON.stringify(r.facts[k]) === JSON.stringify(referenceFacts[k]) }));
  const bad = compared.filter((c) => !c.same).map((c) => c.field);
  return bad.length ? { accepted: false, reason: `mapped values differ from the known facts: ${bad.join(", ")}`, compared } : { accepted: true, reason: "every fact is reproduced exactly", compared };
}

/** A hand-written reference mapping (NOT from a model). Shown on the page as an example the visitor can verify or edit. */
export const HAND_MAPPING = {
  fields: {
    lotId: { from: "lot_ref" },
    partId: { from: "item_code" },
    quantity: { from: "qty_cases", op: "times", with: "pieces_per_case" },
    status: { from: "state", op: "lowercase" },
    specFlag: { from: "cert_text", op: "after", with: "Process capability:" },
    history: { from: "recent_outcomes", op: "letters", map: { A: "accept", R: "reject" } },
  },
};

/** Second drift (version 3, nested): a hand-written reference mapping, NOT from a model. */
export const HAND_MAPPING_V3 = {
  fields: {
    lotId: { from: "lot.ref" },
    partId: { from: "lot.item.code" },
    quantity: { from: "stock.kilo_pieces", op: "times", with: "stock.pieces_per_kilo" },
    status: { from: "release.code", op: "lookup", map: { 1: "released", 2: "quarantined" } },
    specFlag: { from: "capability.grade", op: "lookup", map: { A: "capable", B: "marginal", C: "not-capable" } },
    history: { from: "outcomes.accepted", op: "mapeach", map: { true: "accept", false: "reject" } },
  },
};

/** A rogue v3 reply: the multiplier says 100 while kilo_pieces still counts thousands, so the mapped quantity is a tenth of the real one. */
export function rogueV3(reply) {
  return { ...reply, stock: { ...reply.stock, pieces_per_kilo: 100 } };
}

/** The two drifts the page offers: which supplier action to call, the hand mapping and the lie to try. */
export const DRIFTS = {
  v2: { action: "get_lot_answers_v2", mapping: HAND_MAPPING, rogue: (r) => rogueV2(r) },
  v3: { action: "get_lot_answers_v3", mapping: HAND_MAPPING_V3, rogue: (r) => rogueV3(r) },
};

/**
 * A rogue supplier: its v2 reply says the case size is 10 pieces while qty_cases is still 50 (the lot really has 5000 pieces = 50 cases of
 * 100), so the mapped quantity is 500, not 5000. Simulated by tampering with a received reply on the page; the mapping is the honest
 * one, the data lies.
 */
export function rogueV2(reply) {
  return { ...reply, pieces_per_case: 10 };
}

/** The move protocol the harness asks the model for: strict JSON, no tools. */
export function parseMappingMove(text) {
  const s = String(text ?? "");
  const start = s.indexOf("{");
  if (start < 0) return { ok: false, why: "no JSON object" };
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) {
      let v;
      try { v = JSON.parse(s.slice(start, i + 1)); } catch { return { ok: false, why: "bad JSON" }; }
      if (v?.type === "mapping" && isObj(v.fields)) return { ok: true, mapping: { fields: v.fields }, note: typeof v.note === "string" ? v.note.slice(0, 400) : "" };
      return { ok: false, why: "JSON does not match the protocol" };
    }
  }
  return { ok: false, why: "unbalanced JSON" };
}
