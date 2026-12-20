// Consent log: a visible record of exactly what this page sent to each partner, and what the
// visitor decided. It is a pure data class (testable in Node) plus a small renderer.
// It stores only what is passed in. Callers must never pass names, emails or booking codes
// (a good rule for any partner site); record() rejects text that looks like an email address as a guard.

export class ConsentLog {
  constructor() {
    this.entries = [];
  }

  /**
   * @param {{peer:string, host:string, request:string, decision:"allow"|"always"|"decline"|"skipped", at?:string}} e
   * @returns {object} the stored entry
   */
  record(e) {
    if (!e || typeof e.request !== "string" || typeof e.host !== "string") {
      throw new Error("ConsentLog.record needs host and request strings");
    }
    if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(e.request)) {
      throw new Error("ConsentLog refuses a request containing an email address");
    }
    const entry = {
      at: e.at || new Date().toISOString(),
      peer: String(e.peer ?? e.host),
      host: e.host,
      request: e.request,
      // What the visitor saw on the consent card: first 140 characters (runtime behaviour).
      shownOnCard: e.request.slice(0, 140),
      sentFully: e.decision === "allow" || e.decision === "always",
      decision: e.decision,
    };
    this.entries.push(entry);
    return entry;
  }

  /** Plain text export, one line per entry. */
  toText() {
    return this.entries
      .map((x) => `${x.at} | ${x.peer} (${x.host}) | ${x.decision} | ${x.sentFully ? "sent" : "NOT sent"} | ${x.request}`)
      .join("\n");
  }

  /** Render into a <ol> element. Uses textContent only, never innerHTML. */
  render(listEl, emptyText = "Nothing has been sent to any partner.") {
    listEl.textContent = "";
    const doc = listEl.ownerDocument;
    if (!this.entries.length) {
      const li = doc.createElement("li");
      li.textContent = emptyText;
      listEl.append(li);
      return;
    }
    for (const x of this.entries) {
      const li = doc.createElement("li");
      li.textContent = `${x.peer} (${x.host}) - ${x.decision}${x.sentFully ? "" : " - not sent"}: ${x.request}`;
      listEl.append(li);
    }
  }
}
