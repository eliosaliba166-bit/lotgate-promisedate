// Hash-chained receipt for one decision. Pure module (Web Crypto only), runs in the browser and in Node 20+.
// The hash shows the record was not changed after it was made. It does NOT prove who made it or that partners were honest.
// Same chain as the LotGate and PromiseDate desks, with your own FORMAT string.

export function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

export async function sha256(text) {
  const buf = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class Receipt {
  /** Change this to your own name, e.g. "my-partner-receipt-v1". It is the first link of the chain. */
  static FORMAT = "starter-receipt-v1";

  static async chain(sent, body, format = Receipt.FORMAT) {
    const hashes = [];
    let prev = await sha256(format);
    for (const e of sent) {
      prev = await sha256(`${prev}|${canon(e)}`);
      hashes.push(prev);
    }
    return { chain: hashes, hash: await sha256(`${prev}|${canon(body)}`) };
  }

  /** entries: consent-log entries. result: any plain JSON object describing the decision. */
  static async make({ result, entries }) {
    const sent = entries.map((e) => ({ peer: e.peer, host: e.host, request: e.request, decision: e.decision }));
    const body = { format: Receipt.FORMAT, demo: true, result, sent };
    const { chain, hash } = await Receipt.chain(sent, body);
    return { ...body, chain, hash };
  }

  static async verify(receipt) {
    try {
      const { chain, hash, ...body } = receipt;
      if (body.format !== Receipt.FORMAT || !Array.isArray(body.sent) || !Array.isArray(chain)) return { ok: false, code: "not-receipt" };
      const again = await Receipt.chain(body.sent, body);
      const at = again.chain.findIndex((h, i) => h !== chain[i]);
      if (again.chain.length !== chain.length || at >= 0) return { ok: false, code: at >= 0 ? "entry" : "count", badIndex: at };
      if (again.hash !== hash) return { ok: false, code: "body" };
      return { ok: true, code: "ok", entries: body.sent.length };
    } catch {
      return { ok: false, code: "error" };
    }
  }
}
