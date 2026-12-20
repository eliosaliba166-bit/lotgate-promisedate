// Fictional DEMO data for the LotGate supplier site. Nothing here is a real company, lot or measurement.
// Pure module: no DOM, no network, no storage. The page, the bridge and the tests share it.
//
// Privacy, honestly: this is a static site with no server, so anything shipped in a file is public.
// Costs, other customers and exact process data are therefore NOT in this bundle at all. A real supplier
// would hold them on a server. Tests check that no published file contains such fields.

export const DEMO_LABEL = "DEMO DATA: a fictional supplier, invented for this demo. Not real lots, customers or measurements.";

const LOTS = [
  {
    public: { lotId: "L-2026-0412", partId: "BOLT-M8", description: "M8 x 40 hex bolt, zinc plated", quantity: 5000, producedOn: "2026-11-03", status: "released",
      spec: { characteristic: "shank diameter (mm)", lsl: 7.90, usl: 8.00 }, declaredCpk: 1.45, declaredFractionDefective: 0.004 },
  },
  {
    public: { lotId: "L-2026-0413", partId: "BOLT-M8", description: "M8 x 40 hex bolt, zinc plated", quantity: 5000, producedOn: "2026-11-10", status: "released",
      spec: { characteristic: "shank diameter (mm)", lsl: 7.90, usl: 8.00 }, declaredCpk: 1.12, declaredFractionDefective: 0.011 },
  },
  {
    public: { lotId: "L-2026-0420", partId: "WASH-M8", description: "M8 flat washer, steel", quantity: 20000, producedOn: "2026-11-17", status: "released",
      spec: { characteristic: "inner diameter (mm)", lsl: 8.40, usl: 8.60 }, declaredCpk: 1.67, declaredFractionDefective: 0.001 },
  },
  {
    public: { lotId: "L-2026-0377", partId: "BOLT-M8", description: "M8 x 40 hex bolt, zinc plated", quantity: 5000, producedOn: "2026-10-06", status: "quarantined",
      spec: { characteristic: "shank diameter (mm)", lsl: 7.90, usl: 8.00 }, declaredCpk: 0.92, declaredFractionDefective: 0.034 },
  },
];

// Lot outcomes per part at the buyer, oldest first. Invented for the demo.
const HISTORY = {
  "BOLT-M8": ["accept", "accept", "accept", "accept", "reject", "accept", "accept", "reject", "accept", "accept", "accept", "reject"],
  "WASH-M8": ["accept", "accept", "accept", "accept", "accept", "accept", "accept", "accept", "accept", "accept"],
};

const copy = (x) => JSON.parse(JSON.stringify(x));

export class SupplierData {
  static HISTORY_MAX = 50;
  static REASONS = ["nonconforming-sample", "documentation-mismatch", "damaged-in-transit"];

  static lotIds() {
    return LOTS.map((l) => l.public.lotId);
  }

  static partIds() {
    return Object.keys(HISTORY);
  }

  /** Public fields of one lot, or {found:false}. Copies by name, never spreads the record. */
  static getLot(lotId) {
    const rec = LOTS.find((l) => l.public.lotId === lotId);
    if (!rec) return { found: false, reason: `No lot with id ${String(lotId).slice(0, 40)} in this demo.` };
    return { found: true, demo: true, label: DEMO_LABEL, lot: copy(rec.public),
      keptPrivate: "Costs, other customers and exact process data are not shared." };
  }

  /** Last `limit` lot outcomes of a part, oldest first. */
  static getLotHistory(partId, limit = 10) {
    const all = HISTORY[partId];
    if (!all) return { found: false, reason: `No history for part ${String(partId).slice(0, 40)} in this demo.` };
    if (!Number.isInteger(limit) || limit < 1 || limit > SupplierData.HISTORY_MAX) {
      throw new RangeError(`limit must be an integer from 1 to ${SupplierData.HISTORY_MAX}`);
    }
    return { found: true, demo: true, label: DEMO_LABEL, partId, history: all.slice(-limit), oldestFirst: true,
      keptPrivate: "Costs, other customers and exact process data are not shared." };
  }

  /** The supplier's own one-word flag from its declared Cpk: capable (>= 1.33), marginal (>= 1.00), not-capable (< 1.00). */
  static specFlag(declaredCpk) {
    return declaredCpk >= 1.33 ? "capable" : declaredCpk >= 1 ? "marginal" : "not-capable";
  }

  /**
   * ANSWERS-ONLY read: the least the buyer's desk needs to plan an inspection, and nothing else.
   * Sent: lot id, part id, quantity, status, one spec flag, the last `limit` accept/reject outcomes (the ordered list the
   * switching rule needs; the older outcomes stay home) and their counts. NOT sent: description, spec limits, declared Cpk,
   * declared fraction defective, production date, label, any free text. Built field by field, never spread from a record.
   */
  static getLotAnswers(lotId, limit = 10) {
    const rec = LOTS.find((l) => l.public.lotId === lotId);
    if (!rec) return { found: false, reason: `No lot with id ${String(lotId).slice(0, 40)} in this demo.` };
    const all = HISTORY[rec.public.partId] ?? [];
    const h = all.slice(-limit);
    const reject = h.filter((x) => x === "reject").length;
    return { found: true, answersOnly: true,
      lot: { lotId: rec.public.lotId, partId: rec.public.partId, quantity: rec.public.quantity, status: rec.public.status, specFlag: SupplierData.specFlag(rec.public.declaredCpk) },
      history: h, historyCounts: { accept: h.length - reject, reject, total: h.length }, oldestFirst: true };
  }

  /**
   * DRIFT DEMO: the supplier's "version 2" answers. Same facts as getLotAnswers, but the supplier renamed the fields, changed the
   * unit of the quantity (cases of 100 pieces, not pieces), spelled the status in capitals, wrote the history as one letter per
   * lot (A accept, R reject) and added a free-text certificate line. A hard-wired v1 integration cannot read this.
   * Nothing private is added: the same answers-only facts, in a different shape. Demo data, fictional.
   */
  static V2_CASE_SIZE = 100;
  static getLotAnswersV2(lotId, limit = 10) {
    const rec = LOTS.find((l) => l.public.lotId === lotId);
    if (!rec) return { ok: false, error: `No lot with id ${String(lotId).slice(0, 40)} in this demo.` };
    const all = HISTORY[rec.public.partId] ?? [];
    const h = all.slice(-limit);
    const flag = SupplierData.specFlag(rec.public.declaredCpk);
    return { ok: true, schema: "lot-answers/2", answers_only: true,
      lot_ref: rec.public.lotId, item_code: rec.public.partId,
      qty_cases: rec.public.quantity / SupplierData.V2_CASE_SIZE, pieces_per_case: SupplierData.V2_CASE_SIZE,
      state: rec.public.status.toUpperCase(),
      cert_text: `Process capability: ${flag.toUpperCase()} (supplier's own flag). Certificate issued by the supplier, demo text.`,
      recent_outcomes: h.map((x) => (x === "reject" ? "R" : "A")).join(""), outcomes_oldest_first: true };
  }

  /**
   * DRIFT DEMO 2 (C54): the supplier's "version 3" answers, a second and different kind of change. Not a rename: the facts are nested
   * (lot.ref, lot.item.code), the quantity is in thousands of pieces with its own multiplier, the status is a number code
   * (1 released, 2 quarantined; the code table is in the action description), the capability is a grade letter (A capable,
   * B marginal, C not-capable) and the history is a list of true/false (true = accept), oldest first. Nothing private is added.
   * Demo data, fictional.
   */
  static V3_UNIT = 1000;
  static getLotAnswersV3(lotId, limit = 10) {
    const rec = LOTS.find((l) => l.public.lotId === lotId);
    if (!rec) return { ok: false, error: `No lot with id ${String(lotId).slice(0, 40)} in this demo.` };
    const h = (HISTORY[rec.public.partId] ?? []).slice(-limit);
    const flag = SupplierData.specFlag(rec.public.declaredCpk);
    return { ok: true, schema: "lot-answers/3", answers_only: true,
      lot: { ref: rec.public.lotId, item: { code: rec.public.partId } },
      stock: { kilo_pieces: rec.public.quantity / SupplierData.V3_UNIT, pieces_per_kilo: SupplierData.V3_UNIT },
      release: { code: rec.public.status === "released" ? 1 : 2 },
      capability: { grade: { capable: "A", marginal: "B", "not-capable": "C" }[flag] },
      outcomes: { oldest_first: true, accepted: h.map((x) => x !== "reject") } };
  }

  /** Why a quarantine acknowledgment would be refused now, or "" when it is fine. */
  static quarantineProblem(a) {
    const rec = LOTS.find((l) => l.public.lotId === a.lotId);
    if (!rec) return `No lot with id ${String(a.lotId).slice(0, 40)}.`;
    if (!SupplierData.REASONS.includes(a.reasonCode)) return "Unknown reason code.";
    if (!Number.isInteger(a.sampleSize) || a.sampleSize < 1) return "sampleSize must be a whole number of at least 1.";
    if (!Number.isInteger(a.defectsFound) || a.defectsFound < 0) return "defectsFound must be a whole number of at least 0.";
    if (a.defectsFound > a.sampleSize) return "defectsFound cannot be larger than sampleSize.";
    if (a.sampleSize > rec.public.quantity) return "sampleSize cannot be larger than the lot.";
    if (rec.public.status === "quarantined") return "This lot is already quarantined at the supplier. Nothing to acknowledge.";
    return "";
  }

  /** Lines shown in the window before the supplier confirms. */
  static summaryLines(a, lang = "en") {
    const lot = LOTS.find((l) => l.public.lotId === a.lotId).public;
    if (lang === "ar") {
      return [
        `الدفعة ${lot.lotId} (${lot.partId}، ${lot.quantity} قطعة)`,
        `يفيد المشتري بوجود ${a.defectsFound} قطعة غير مطابقة في عينة من ${a.sampleSize}. رمز السبب: ${a.reasonCode}.`,
        "الأثر: تُسجَّل الدفعة هنا محجورة. لا يمكن التراجع عن ذلك من هذه النافذة.",
      ];
    }
    return [
      `Lot ${lot.lotId} (${lot.partId}, ${lot.quantity} pieces)`,
      `Buyer reports ${a.defectsFound} nonconforming in a sample of ${a.sampleSize}. Reason: ${a.reasonCode}.`,
      "Effect: the lot is marked quarantined here. This cannot be undone from this window.",
    ];
  }

  /** Deterministic 6-hex reference (FNV-1a) so a stranger can recompute it. Not a secret. */
  static reference(a) {
    let h = 0x811c9dc5;
    for (const ch of `${a.lotId}|${a.reasonCode}|${a.sampleSize}|${a.defectsFound}`) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `QACK-${a.lotId}-${h.toString(16).padStart(8, "0").slice(0, 6).toUpperCase()}`;
  }

  /** The change. Without a server it is kept only in the window; the page says so. */
  static acknowledge(a) {
    return { reference: SupplierData.reference(a), lotId: a.lotId, status: "quarantined",
      summary: `Lot ${a.lotId} acknowledged as quarantined (${a.defectsFound}/${a.sampleSize} nonconforming, ${a.reasonCode}).`,
      keptOnlyInThisWindow: true };
  }
}
