// LotGate desk: the "with a model" path, as a small tested loop. Pure module (no DOM, no network).
//
// A model (real or scripted) is anything with next(messages) -> {type:"call", name, args} | {type:"final", text}.
// The loop runs the function the model asked for, but ONLY a function in the allowlist the page gives it, feeds the
// answer back, and stops after maxSteps. The page's allowlist has one tool, ask_oracle, which shows the visitor the
// consent card first and sends nothing if they decline.
//
// ScriptedModel is NOT an AI. It follows a fixed script so the function-call path can be tested and shown without a
// key; every transcript it produces says so. A real model run is not measured (it needs a visitor's own AI key).
// A grounding check compares every number in the final text with the numbers the oracle actually returned.

export class ScriptedModel {
  scripted = true;
  /** @param {{call:{name:string,args:object}, say:(toolResult:object)=>string, sayFailed:string}} script */
  constructor(script) {
    this.script = script;
  }

  next(messages) {
    const lastTool = [...messages].reverse().find((m) => m.role === "tool");
    if (!lastTool) return { type: "call", name: this.script.call.name, args: this.script.call.args };
    const r = lastTool.result;
    return { type: "final", text: r?.ok === true ? this.script.say(r) : this.script.sayFailed };
  }
}

// C32 figure gate lives in the shared shell folder, which exists next to this file only in a built site (dist). Tests that import src directly get no gate.
let gateFigures = null;
try { ({ gateFigures } = await import("./shell/c32-core.js")); } catch { gateFigures = null; }

const NUM = /\d+(?:\.\d+)?/g;

/** All numbers in some JSON-able value, as strings, with their decimals count. */
function numbersIn(v) {
  const out = [];
  const walk = (x) => {
    if (typeof x === "number" && Number.isFinite(x)) out.push(x);
    else if (typeof x === "string") for (const m of x.match(NUM) ?? []) out.push(Number(m));
    else if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === "object") Object.values(x).forEach(walk);
  };
  walk(v);
  return out;
}

export class ModelPath {
  static LABEL_SCRIPTED = "SCRIPTED MODEL: a fixed script, not an AI. It shows the function-call path with no key. Demo data.";
  static LABEL_REAL = "A MODEL YOU CONFIGURED: its words are not checked for truth; only the numbers are compared with the oracle's reply.";

  /**
   * True when every number in `text` equals some number the oracle returned (rounded to the digits shown in the
   * text) or one the visitor asked about. Otherwise lists the numbers it could not trace.
   */
  static grounded(text, transcript) {
    const allowed = numbersIn(transcript.filter((t) => t.role === "tool" || t.role === "call").map((t) => t.result ?? t.args));
    const asked = numbersIn(transcript.filter((t) => t.role === "user").map((t) => t.text));
    const untraced = [];
    for (const m of String(text).match(NUM) ?? []) {
      const dec = (m.split(".")[1] ?? "").length;
      const x = Number(m);
      const ok = asked.includes(x) || allowed.some((a) => Math.abs(a - x) <= 0.5 * 10 ** -dec + 1e-12 && (dec > 0 || a === x));
      if (!ok) untraced.push(m);
    }
    return { ok: untraced.length === 0, untraced };
  }

  static CHANGE_CLAIM = /\b(?:i(?:'ve| have)?|we(?:'ve| have)?|has been|have been|was|were)\s+(?:now\s+|already\s+|successfully\s+)?(?:sent|reserved|booked|quarantined|changed|updated|released|submitted|saved|deleted|cancelled|canceled|paid|placed|ordered|approved|rejected|blocked|emailed|notified)\b|\b(?:تم|قمت ب|لقد)\s*(?:إرسال|ارسال|حجز|حجر|تغيير|تحديث|إلغاء|دفع|إخطار|حفظ|حذف)/giu;

  /**
   * Turn check (B17), run on every final reply, also when nothing is wrong. Pure code, wording-based and NOT a truth check:
   * (1) a sentence in the reply that CLAIMS a change (sent, reserved, quarantined ...) while no function with a changing effect
   * was called in this turn is listed as "claimed a change that did not happen"; the desk's functions here are all read-only, so
   * any such claim is unmatched. (2) the numbers in the reply that no partner reply or question contains (the grounding check).
   * @param {string} text the model's final reply
   * @param {object[]} transcript the turn's transcript
   * @param {{changing?:string[]}} opts names of called functions that really change something (none on the desks)
   */
  static turnCheck(text, transcript, { changing = [] } = {}) {
    const said = String(text ?? "");
    const claims = [];
    for (const sentence of said.split(/(?<=[.!?؟\n])\s+/)) {
      ModelPath.CHANGE_CLAIM.lastIndex = 0;
      // A negation ("nothing was sent", "not reserved") or a status fact about someone else ("sent by the carrier") is not a claim of a change by the model.
      if (/\b(?:no|not|nothing|never|n't|none|without)\b|\bby the\b|\bby (?:a|an|them|him|her)\b|لم |لا /i.test(sentence)) continue;
      if (ModelPath.CHANGE_CLAIM.test(sentence) || /\b(?:i(?:'ll| will)|order|it) (?:placed|send|sent)\b|\bdone\b.*\b(?:placed|sent|reserved)\b/i.test(sentence)) claims.push(sentence.trim().slice(0, 160));
    }
    const didChange = transcript.some((t) => t.role === "call" && changing.includes(t.name));
    const unmatched = didChange ? [] : claims;
    const g = ModelPath.grounded(said, transcript);
    const total = (said.match(NUM) ?? []).length;
    return { claimsFound: claims.length, unmatchedClaims: unmatched, changeCalls: transcript.filter((t) => t.role === "call" && changing.includes(t.name)).length,
      numbers: { total, grounded: total - g.untraced.length, untraced: g.untraced }, ok: unmatched.length === 0 && g.ok };
  }

  /** C32 figure gate: removes figures (numbers, dates, percents) that no tool reply or question contains, and counts them. Figures only, not wording or truth. */
  static gate(text, transcript) {
    if (!gateFigures) return null;
    const values = transcript.filter((t) => t.role === "tool" || t.role === "call" || t.role === "user").map((t) => t.result ?? t.args ?? t.text);
    return gateFigures(text, values, { maxShare: 0.5, fallback: ModelPath.GATE_FALLBACK });
  }
  static GATE_FALLBACK = "Answer replaced: too many figures in it were not in the partners' replies. Use the desk's own numbers on this page.";

  /**
   * @param {{model:{next:Function, scripted?:boolean}, tools:Record<string,(args:object)=>Promise<object>>, question:string, maxSteps?:number}} p
   * @returns {Promise<{scripted:boolean, label:string, transcript:object[], final:string|null, grounded:{ok:boolean,untraced:string[]}|null, stopped:string}>}
   */
  static async run({ model, tools, question, maxSteps = 4 }) {
    const scripted = model?.scripted === true;
    const meta = { harness: model?.harness === true, modelName: String(model?.name ?? "").slice(0, 40) };
    const transcript = [{ role: "user", text: question }];
    const messages = [{ role: "user", text: question }];
    for (let step = 0; step < maxSteps; step++) {
      let move;
      try { move = await model.next(messages); } catch { return ModelPath.#end(scripted, transcript, null, "model-error", meta); }
      if (move?.type === "final" && typeof move.text === "string") {
        transcript.push({ role: "model", text: move.text });
        return ModelPath.#end(scripted, transcript, move.text, "final", meta);
      }
      if (move?.type !== "call" || typeof move.name !== "string") return ModelPath.#end(scripted, transcript, null, "bad-move", meta);
      transcript.push({ role: "call", name: move.name, args: move.args ?? {} });
      let result;
      if (!Object.prototype.hasOwnProperty.call(tools, move.name)) result = { ok: false, reason: `No such function: ${move.name.slice(0, 40)}.` };
      else {
        try { result = await tools[move.name](move.args ?? {}); } catch (error) { result = { ok: false, reason: String(error?.message || error).slice(0, 120) }; }
      }
      transcript.push({ role: "tool", name: move.name, result });
      messages.push({ role: "call", name: move.name, args: move.args ?? {} }, { role: "tool", name: move.name, result });
    }
    return ModelPath.#end(scripted, transcript, null, "max-steps", meta);
  }

  static #end(scripted, transcript, final, stopped, meta = { harness: false, modelName: "" }) {
    return { ...meta, scripted, label: scripted ? ModelPath.LABEL_SCRIPTED : ModelPath.LABEL_REAL, transcript, final, grounded: final === null ? null : ModelPath.grounded(final, transcript), gate: final === null ? null : ModelPath.gate(final, transcript), turn: final === null ? null : ModelPath.turnCheck(final, transcript), stopped };
  }
}

/**
 * Test hook. If window.__MODEL_FN__ exists (set by a test harness before the page loads) it is used as the model
 * instead of the scripted one: an async function (messages) => move, or an object { name, next(messages) }.
 * The page then labels the run "A real model (name) via harness". Without the hook nothing changes.
 * The desk's facts for the run are published as window.__MODEL_CTX__ so a harness can put them in its prompt.
 */
export function pickModel(scripted, ctx) {
  const h = globalThis.__MODEL_FN__;
  const next = typeof h === "function" ? h : typeof h?.next === "function" ? (m) => h.next(m) : null;
  if (!next) return scripted;
  globalThis.__MODEL_CTX__ = ctx;
  return { scripted: false, harness: true, name: typeof h === "function" ? (h.modelName ?? "model") : (h.name ?? "model"), next };
}

/** The page's scripted run: ask the oracle for a plan, then state what it said. Words are fixed; numbers come from the reply. */
export function planScript({ p1, p2, lotSize, tightened = false }) {
  // Same question as the page's plan: when the lot is on tightened inspection it asks for the tightened design,
  // so the replay never shows a different plan from the one on the page.
  const args = { question: tightened ? "design_plan_tightened" : "design_plan", p1, p2, ...(lotSize ? { lotSize } : {}) };
  return new ScriptedModel({
    call: { name: "ask_oracle", args },
    say: (r) => {
      const a = r.answer ?? {};
      return a.found ? `The oracle's ${tightened ? "tightened " : ""}plan for AQL ${p1} and RQL ${p2}${lotSize ? ` on a lot of ${lotSize}` : ""}: sample ${a.n} pieces, accept up to ${a.c} nonconforming (${a.model}). Chance of accepting a lot at the AQL: ${Number(a.paAtP1).toFixed(4)}; at the RQL: ${Number(a.paAtP2).toFixed(4)}.` : "The oracle found no plan for these levels.";
    },
    sayFailed: "I could not get the oracle's answer (declined or unreachable), so I give no numbers.",
  });
}
