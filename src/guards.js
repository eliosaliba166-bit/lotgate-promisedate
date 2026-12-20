// Desk guards shared by both desks (LotGate and PromiseDate). Pure module: no DOM, no network.
// Our own code, written for this project. Four rules, all enforced in code, none left to the page text:
//  1. EgressGuard   - nothing that looks like a private field leaves the desk; a blocked attempt is logged.
//  2. CallCaps      - a daily cap per partner and per topic (action); the 31st call is refused, not sent.
//  3. Ledger        - a local record of decisions with Undo, Export and Delete-everything.
//  4. StaleGuard    - an irreversible action refuses if the plan changed after the card was shown.
// AnswerBook keeps only the answers the desk needs from a partner reply and counts what it did not keep.
// Demo data only. Nothing here stores a name, email or phone number.

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export class EgressGuard {
  /**
   * @param {{keys:string[], secrets?:Array<string|number>}} cfg  keys: field names that must never be sent
   * (matched ignoring case, dashes and underscores). secrets: exact values that must never appear in a request.
   */
  constructor({ keys, secrets = [] }) {
    this.keys = new Set(keys.map(norm));
    this.secrets = secrets.map(String).filter((s) => s.length >= 3);
  }

  /** All problems found in one outgoing value (deep). Empty list means clean. */
  scan(value, path = "args") {
    const hits = [];
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) {
        if (this.keys.has(norm(k))) hits.push({ path: `${path}.${k}`, why: "private field" });
        hits.push(...this.scan(v, `${path}.${k}`));
      }
    } else if (typeof value === "string") {
      if (EMAIL.test(value)) hits.push({ path, why: "email address" });
      for (const s of this.secrets) if (value.includes(s)) hits.push({ path, why: "private value" });
    } else if (typeof value === "number") {
      if (this.secrets.includes(String(value))) hits.push({ path, why: "private value" });
    }
    return hits;
  }
}

/**
 * TextGuard (C53, B34/B36): scans FREE TEXT a visitor typed, before the desk parses it or sends anything.
 * Finds email addresses, phone numbers (also Arabic-Indic digits), street addresses and the names of third-party people.
 * A heuristic with fixed patterns, NOT a complete privacy filter: it can miss a leak and it can block a harmless text,
 * and it says so on the page. It never returns the matched text, only the kind, so the "blocked" row cannot leak what it blocked.
 * Lot ids, ISO dates, part ids, receipt references and plain quantities are removed before scanning so they are not flagged.
 */
export class TextGuard {
  static ALLOW = new Set(["lotgate", "promisedate", "desk", "supplier", "oracle", "shop", "carrier", "lot", "bolt", "bolts", "washer", "washers", "rana", "check", "plan", "accept", "reject", "hold", "allow", "decline", "found", "sample", "from"]);

  static #digits(s) {
    return String(s).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
  }

  /** Kinds of private-looking content in `text`: a list of "email" | "phone" | "address" | "name" (empty means nothing found). */
  static kinds(text) {
    const raw = TextGuard.#digits(String(text ?? "").slice(0, 200000));
    const t = raw
      .replace(/QACK-L-\d{4}-\d{4}-[0-9A-Fa-f]{6}/g, " ")
      .replace(/\bL-\d{4}-\d{4}\b/gi, " ")
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ")
      .replace(/\b[A-Z]{3,6}-M\d+\b/g, " ");
    const found = new Set();
    if (EMAIL.test(t)) found.add("email");
    for (const m of t.matchAll(/\+?\d[\d\s().\-]{6,}\d/g)) {
      const s = m[0], n = s.replace(/\D/g, "").length;
      const groups = s.split(/[\s().\-]+/).filter(Boolean).length;
      const lead = /^(\+|00)/.test(s);
      const plain = !/[\s().\-]/.test(s), digits = s.replace(/\D/g, "");
      const allFours = s.split(/[\s().\-]+/).filter(Boolean).every((x) => x.length >= 4);
      if ((lead && n >= 8) || (plain && (n >= 9 || (n === 8 && /^[078]/.test(digits)))) || (!plain && n >= 8 && groups >= 3 && !allFours)) found.add("phone");
    }
    if (/\b\d{1,5}\s+(?:[A-Za-z']+\s+){1,3}(?:street|st|road|rd|avenue|ave|boulevard|blvd|lane|ln|drive|dr|building|bldg|floor)\b/i.test(t)
      || /\bp\.?\s?o\.?\s?box\s*\d+/i.test(t) || /(?:شارع|بناية|طابق|ص\.ب)\s*\S+/.test(t)) found.add("address");
    const notAllowed = (words) => words.some((w) => !TextGuard.ALLOW.has(w.toLowerCase()));
    const cue = /\b(?:[Mm]y name is|[Cc]ontact|[Aa]sk|[Ee]mail|[Ss]igned|[Rr]egards,?)\s+(?:(?:[Mm]r|[Mm]rs|[Mm]s|[Dd]r|[Ee]ng|[Pp]rof)\.?\s+)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})/g;
    for (const m of t.matchAll(cue)) if (notAllowed(m[1].split(/\s+/))) found.add("name");
    if (/\b(?:Mr|Mrs|Ms|Dr|Eng|Prof)\.?\s+[A-Z][a-z]+/.test(t)) found.add("name");
    if (/(?:اسمي|السيد|السيدة|الدكتور|المهندس)\s+\S+/.test(t)) found.add("name");
    return [...found];
  }

  /** {ok, kinds}. `ok` false means the text must not be parsed, stored or sent. */
  static check(text) {
    const kinds = TextGuard.kinds(text);
    return { ok: kinds.length === 0, kinds };
  }
}

export class CallCaps {
  /**
   * @param {{perPeer:number, perTopic:number, today?:()=>string, store?:{get:(k:string)=>string|null,set:(k:string,v:string)=>void}}} cfg
   * `store` is optional (the page passes localStorage inside try/catch); without it the counts live in memory only.
   */
  constructor({ perPeer = 40, perTopic = 20, today = () => new Date().toISOString().slice(0, 10), store = null } = {}) {
    this.perPeer = perPeer;
    this.perTopic = perTopic;
    this.today = today;
    this.store = store;
    this.counts = { day: today(), peer: {}, topic: {} };
    try {
      const raw = store?.get("deskCaps");
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.day === this.counts.day) this.counts = parsed;
    } catch { /* storage may be blocked: counts stay in memory */ }
  }

  roll() {
    if (this.counts.day !== this.today()) this.counts = { day: this.today(), peer: {}, topic: {} };
  }

  /** {ok, reason?}. Does not count. */
  check(peer, action) {
    this.roll();
    const p = this.counts.peer[peer] ?? 0;
    const t = this.counts.topic[`${peer}:${action}`] ?? 0;
    if (p >= this.perPeer) return { ok: false, scope: "peer", used: p, limit: this.perPeer };
    if (t >= this.perTopic) return { ok: false, scope: "topic", used: t, limit: this.perTopic };
    return { ok: true };
  }

  use(peer, action) {
    this.roll();
    this.counts.peer[peer] = (this.counts.peer[peer] ?? 0) + 1;
    const k = `${peer}:${action}`;
    this.counts.topic[k] = (this.counts.topic[k] ?? 0) + 1;
    try { this.store?.set("deskCaps", JSON.stringify(this.counts)); } catch { /* ignore */ }
  }

  /** Rows for the page: one per peer and topic seen today, plus the limits. */
  summary() {
    this.roll();
    return { day: this.counts.day, perPeer: this.perPeer, perTopic: this.perTopic, peer: { ...this.counts.peer }, topic: { ...this.counts.topic } };
  }

  reset() {
    this.counts = { day: this.today(), peer: {}, topic: {} };
    try { this.store?.set("deskCaps", JSON.stringify(this.counts)); } catch { /* ignore */ }
  }
}

export class Ledger {
  /** @param {{log?:{entries:object[]}}} cfg  log: the consent log, emptied by deleteAll so the page keeps nothing. */
  constructor({ log = null } = {}) {
    this.items = [];
    this.log = log;
    this.nextId = 1;
  }

  /** Add one decision record. `data` must be plain JSON (no names or emails). */
  add(kind, summary, data = {}) {
    if (EMAIL.test(summary) || EMAIL.test(JSON.stringify(data))) throw new Error("Ledger refuses an email address");
    const item = { id: this.nextId++, at: new Date().toISOString(), kind, summary: String(summary), data: JSON.parse(JSON.stringify(data)) };
    this.items.push(item);
    return item;
  }

  /**
   * Undo removes the newest record from THIS page's ledger. It cannot recall anything already sent to a partner,
   * and it cannot reverse an irreversible partner action; the returned `note` says so.
   */
  undo() {
    const item = this.items.pop();
    if (!item) return { ok: false, reason: "nothing to undo" };
    const note = item.kind === "irreversible" ? "The partner's own record stays; only this page's copy was removed." : "Only this page's copy was removed; anything already sent stays sent.";
    return { ok: true, undone: item, note };
  }

  exportJSON() {
    return JSON.stringify({ format: "desk-ledger-v1", demo: true, items: this.items }, null, 2);
  }

  /** Delete everything this page holds: ledger items and the consent log entries. Returns how many of each. */
  deleteAll() {
    const ledger = this.items.length;
    const log = this.log ? this.log.entries.length : 0;
    this.items = [];
    if (this.log) this.log.entries.length = 0;
    return { ledger, log };
  }
}

export class StaleGuard {
  /** Stable short fingerprint (FNV-1a over sorted-key JSON) of whatever the card showed. Not a secret. */
  static fingerprint(value) {
    const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}` : JSON.stringify(v));
    let h = 0x811c9dc5;
    for (const ch of canon(value)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, "0");
  }

  /** Is `shown` (the fingerprint taken when the card was shown) still the fingerprint of `current`? */
  static check(shown, current) {
    const now = StaleGuard.fingerprint(current);
    return shown === now ? { ok: true } : { ok: false, shown, now, reason: "The plan changed after the card was shown. Nothing was sent. Review and ask again." };
  }
}

export class AnswerBook {
  /**
   * Keep only the named fields of a partner reply (shallow) and count the rest as withheld. The desk then shows,
   * logs and receipts only the kept fields. HONEST LIMIT: in this demo the partner still SENDS the whole reply
   * over the bridge; "withheld" means this desk drops it before display, logging and the receipt.
   */
  static reduce(reply, keep) {
    const answers = {};
    let withheld = 0;
    for (const [k, v] of Object.entries(reply ?? {})) {
      if (keep.includes(k)) answers[k] = v; else withheld++;
    }
    return { answers, withheld, kept: Object.keys(answers).length };
  }
}

/**
 * Wraps a flow's gated() with the guards. Install once: `Guards.install(flow, {egress, caps, hold})`.
 * `hold(reason, peer, code)` builds the flow's own DeskHold, so each desk keeps its own error class.
 * Order: egress first (a leak is never counted or sent), then the daily cap, then the real gated call.
 */
export class Guards {
  static install(flow, { egress, caps, hold }) {
    const inner = flow.gated.bind(flow);
    flow.guards = { egress, caps, blocked: [] };
    flow.gated = async (peer, action, args, effect = "read") => {
      const hits = egress.scan(args);
      if (hits.length) {
        const request = `${action} ${JSON.stringify(args)}`;
        const row = { peer, action, hits };
        flow.guards.blocked.push(row);
        flow.log.record({ peer, host: "(not sent)", request: request.slice(0, 300), decision: "blocked" });
        throw hold(`Blocked before sending: the request contained ${hits.map((h) => `${h.why} at ${h.path}`).join(", ")}. Nothing was sent.`, peer, "blocked");
      }
      const cap = caps.check(peer, action);
      if (!cap.ok) {
        flow.log.record({ peer, host: "(not sent)", request: `${action} (daily ${cap.scope} cap ${cap.used}/${cap.limit})`, decision: "capped" });
        throw hold(`Daily call cap reached for this ${cap.scope} (${cap.used} of ${cap.limit}). Nothing was sent.`, peer, "capped");
      }
      try {
        const result = await inner(peer, action, args, effect);
        caps.use(peer, action);
        return result;
      } catch (error) {
        if (error?.code !== "declined") caps.use(peer, action); // a call that was sent but failed still counts
        throw error;
      }
    };
    return flow;
  }
}
