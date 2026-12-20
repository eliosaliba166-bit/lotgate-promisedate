// LotGate desk: plain-words intake. Pure module (no DOM, no network).
//
// SCRIPTED PARSER, NOT AN AI. It reads one sentence with fixed patterns so the page has a no-key path. With the visitor's own
// key, a real model reads the free text instead and calls the same tools; this parser is only the labelled stand-in.
// Either way the request becomes the same structured fields, the desk shows them back, and the numbers are decided by code
// (the oracle and the desk's decision rule), never by this text step. When the sentence is unclear it says so and decides nothing.

const LOT_ID = /\bL-\d{4}-\d{4}\b/gi;
// Words that name a part. A word that fits several lots is ambiguous and the desk asks instead of guessing.
const PART_WORDS = [
  { re: /\bbolts?\b/i, part: "BOLT-M8" },
  { re: /\bwashers?\b/i, part: "WASH-M8" },
];
const DEFECT_WORD = "(?:bad|defective|defects?|nonconforming|non-conforming|failures?|failed|rejects?|faulty)";
// A count counts only when it sits right before a defect word and is not part of "3 out of 125 bad" or "1 of 20 failed".
const BAD = new RegExp(`(?<!\\b(?:of|out\\s+of)\\s)\\b(\\d[\\d,]*)\\s*(?:were\\s+)?${DEFECT_WORD}\\b`, "i");
const AMBIGUOUS_COUNT = /\b\d[\d,]*\s+(?:out\s+)?of\s+\d[\d,]*\b/i;
// "no defects", "zero bad", "none were defective" only. "no idea how many are bad" is NOT a zero.
const NONE = new RegExp(`\\b(?:no|zero|0)\\s+(?:were\\s+)?${DEFECT_WORD}\\b|\\bnone\\s+(?:of\\s+them\\s+)?(?:were\\s+|are\\s+)?${DEFECT_WORD}\\b`, "i");
const QTY = /\b(\d[\d,]*)\s+(?:M\d+\s+)?(?:x\s*\d+\s+)?(?:hex\s+)?(?:bolts?|washers?|pieces|parts|units)\b/i;
const FROM_NAME = /\bfrom\s+(?:the\s+)?([A-Z][A-Za-z0-9-]+)\s+(?:lot|supplier|batch)\b/;

const toInt = (s) => Number(String(s).replace(/,/g, ""));

/**
 * @param {string} text what the inspector wrote
 * @param {{lotId:string, partId:string, quantity:number}[]} lots the lots this demo knows (from the supplier's public data)
 * @returns {{lotId:string|null, defects:number|null, quantity:number|null, notes:{key:string, vars?:object}[]}}
 */
export function parseIntake(text, lots) {
  const raw = String(text ?? "").slice(0, 600);
  const notes = [];
  let lotId = null;
  const ids = raw.match(LOT_ID) ?? [];
  const t = raw.replace(LOT_ID, " "); // lot-id digits must never be read as a count
  if (ids.length > 1 && new Set(ids.map((x) => x.toUpperCase())).size > 1) {
    notes.push({ key: "nlAmbiguous", vars: { ids: [...new Set(ids.map((x) => x.toUpperCase()))].join(", ") } });
  } else if (ids.length) {
    const hit = lots.find((l) => l.lotId.toLowerCase() === ids[0].toLowerCase());
    if (hit) lotId = hit.lotId; else notes.push({ key: "nlUnknownLot", vars: { id: ids[0] } });
  } else {
    const pw = PART_WORDS.find((p) => p.re.test(t));
    if (pw) {
      const cands = lots.filter((l) => l.partId === pw.part);
      if (cands.length === 1) lotId = cands[0].lotId;
      else if (cands.length > 1) notes.push({ key: "nlAmbiguous", vars: { ids: cands.map((c) => c.lotId).join(", ") } });
    }
    const nm = t.match(FROM_NAME);
    if (nm) notes.push({ key: "nlNameUnknown", vars: { name: nm[1] } });
  }
  const qm = t.match(QTY);
  const quantity = qm ? toInt(qm[1]) : null;
  const lot = lots.find((l) => l.lotId === lotId);
  if (lot && quantity !== null && quantity !== lot.quantity) notes.push({ key: "nlQtyDiffers", vars: { said: quantity, record: lot.quantity } });
  let defects = null;
  const bm = AMBIGUOUS_COUNT.test(t) ? null : t.match(BAD);
  if (bm) defects = toInt(bm[1]);
  else if (!AMBIGUOUS_COUNT.test(t) && NONE.test(t)) defects = 0;
  if (defects === null) notes.push({ key: "nlNoCount" });
  return { lotId, defects, quantity, notes };
}

/** What the page shows for the scripted no-key example (labelled as an example, not a model). */
export const EXAMPLE_TEXT = "5000 M8 bolts from lot L-2026-0412, found 4 bad in the sample";

/**
 * Plain-language explanation and a supplier note, built from the desk's finished plan and decision. Templates, no model.
 * Returns {key, vars} pairs so the page can render them in the visitor's language. Every figure is copied from the decision.
 * @returns {{explain:{key:string,vars:object}, note:{key:string,vars:object}}|null}
 */
export function explainDecision(plan, decision) {
  if (!plan || !decision || !plan.lot) return null;
  const vars = { lot: plan.lot.lotId, n: plan.n, c: plan.c, d: decision.defectsFound };
  if (decision.verdict === "ACCEPT") return { explain: { key: "nlExplainAccept", vars }, note: { key: "nlNoteAccept", vars } };
  if (decision.verdict === "REJECT") return { explain: { key: "nlExplainReject", vars }, note: { key: "nlNoteReject", vars } };
  return { explain: { key: "nlExplainHold", vars }, note: { key: "nlNoteHold", vars } };
}
