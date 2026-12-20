// Yes / no / unknown / withheld answers for the LotGate supplier (C53, B31-B33). Pure module: no DOM, no network.
// Structured questions only (an enum, a lot id, an optional date): no free text goes in, so nothing typed can leak out.
// DEMO: the hold limits below are invented, fictional values. A real supplier would keep such a limit on its own server;
// this demo site is static, so the limit sits in the bundle and the cap protects against repeated questioning through
// the page and the bridge, not against someone who reads the bundle. The cap is per browser per day (storage on the
// supplier's own origin), not global: a caller that clears storage starts again. The page says this.
import { SupplierData } from "./supplier-data.js";

// Fictional "latest date the supplier can keep this lot on hold for the buyer" (YYYY-MM-DD).
const HOLD_LIMIT = { "L-2026-0412": "2027-03-20", "L-2026-0413": "2027-02-11", "L-2026-0420": "2027-05-02", "L-2026-0377": "2026-12-01" };

export const YN = {
  QUESTIONS: ["lot_released", "can_hold_until", "cpk_at_least"],
  ANSWERS: ["yes", "no", "unknown", "withheld"],
  DISTINCT_PER_LOT_PER_DAY: 5, // different dates asked about one lot per day: each answered question is at most one bit
  REPEAT_PER_QUESTION_PER_DAY: 3, // the same question again: answered the same way, up to this many extra times
  REF_DATE: "2026-12-19", // the demo "today" for the date window, so the window is the same for every visitor
  WINDOW_DAYS: 400,
};

const isoOk = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const dayNo = (s) => Math.floor(Date.parse(`${s}T00:00:00Z`) / 86400000);

export class YesNoGate {
  /** @param {{today?:()=>string, store?:{get:(k:string)=>string|null,set:(k:string,v:string)=>void}|null}} cfg */
  constructor({ today = () => new Date().toISOString().slice(0, 10), store = null } = {}) {
    this.today = today;
    this.store = store;
    this.state = { day: today(), lots: {} };
    try {
      const raw = store?.get("yesNoGate");
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.day === this.state.day && parsed.lots && typeof parsed.lots === "object") this.state = parsed;
    } catch { /* storage may be blocked: the counts then live in memory only */ }
  }

  save() { try { this.store?.set("yesNoGate", JSON.stringify(this.state)); } catch { /* ignore */ } }
  roll() { if (this.state.day !== this.today()) this.state = { day: this.today(), lots: {} }; }

  /** The counters the page shows: distinct questions used for this lot today and the limit. */
  usage(lotId) {
    this.roll();
    const keys = Object.keys(this.state.lots[lotId] ?? {});
    return { day: this.state.day, distinct: keys.length, distinctLimit: YN.DISTINCT_PER_LOT_PER_DAY, repeatLimit: YN.REPEAT_PER_QUESTION_PER_DAY };
  }

  reply(lotId, question, answer, reason) {
    return { found: true, answersOnly: true, yesNo: true, lotId, question, answer, reason, usage: this.usage(lotId),
      note: "Yes, no, unknown or withheld only. Demo data, fictional. Changes nothing." };
  }

  /** @param {{lotId?:string, question?:string, date?:string, value?:number}} q */
  ask(q = {}) {
    this.roll();
    const { lotId, question } = q;
    if (!SupplierData.lotIds().includes(lotId)) return { found: false, answersOnly: true, yesNo: true, answer: "unknown", reason: "no-such-lot" };
    if (!YN.QUESTIONS.includes(question)) return this.reply(lotId, String(question).slice(0, 30), "unknown", "question-not-offered");
    const lot = SupplierData.getLot(lotId).lot;
    if (question === "lot_released") return this.reply(lotId, question, lot.status === "released" ? "yes" : "no", "public-status");
    if (question === "cpk_at_least") return this.reply(lotId, question, "withheld", "private-value"); // never answered, whatever the number
    // can_hold_until: the only question that touches a hidden limit, so it is the one that is capped.
    if (!isoOk(q.date)) return this.reply(lotId, question, "unknown", "bad-date");
    const off = dayNo(q.date) - dayNo(YN.REF_DATE);
    if (off < 0 || off > YN.WINDOW_DAYS) return this.reply(lotId, question, "unknown", "date-outside-window");
    const book = (this.state.lots[lotId] ??= {});
    const key = q.date;
    const real = q.date <= HOLD_LIMIT[lotId] ? "yes" : "no";
    if (key in book) {
      if (book[key] > YN.REPEAT_PER_QUESTION_PER_DAY) return this.reply(lotId, question, "withheld", "repeat-cap");
      book[key] += 1;
      this.save();
      return this.reply(lotId, question, real, "repeat");
    }
    if (Object.keys(book).length >= YN.DISTINCT_PER_LOT_PER_DAY) return this.reply(lotId, question, "withheld", "daily-cap");
    book[key] = 1;
    this.save();
    return this.reply(lotId, question, real, "answered");
  }
}

/** Upper bound on what a caller can learn per day about one lot's hold limit: at most one bit per distinct answered date. */
export function bitsPerDay() { return YN.DISTINCT_PER_LOT_PER_DAY; }
