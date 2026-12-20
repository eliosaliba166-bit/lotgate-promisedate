// Consent card: shows the EXACT text that will be sent, and waits for Allow or Decline. Escape = Decline.
// Browser only (needs a document). Returns a promise of "allow" or "decline". Uses textContent, never innerHTML.
// Wire it as the `ask` function of your flow (see example/flow.js).

export function consentCard({ doc = globalThis.document, host, request, mount, labels = {} }) {
  const L = { allow: "Allow this call", decline: "Decline: skip this partner, send nothing", title: "A partner is asking to be contacted", ...labels };
  return new Promise((resolve) => {
    const card = doc.createElement("section");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", L.title);
    const h = doc.createElement("h3"); h.textContent = L.title;
    const who = doc.createElement("p"); who.textContent = host;
    const pre = doc.createElement("pre"); pre.textContent = request; // the exact text, nothing summarised
    const yes = doc.createElement("button"); yes.type = "button"; yes.textContent = L.allow;
    const no = doc.createElement("button"); no.type = "button"; no.textContent = L.decline;
    const done = (decision) => { doc.removeEventListener("keydown", onKey); card.remove(); resolve(decision); };
    const onKey = (e) => { if (e.key === "Escape") done("decline"); };
    yes.addEventListener("click", () => done("allow"));
    no.addEventListener("click", () => done("decline"));
    doc.addEventListener("keydown", onKey);
    card.append(h, who, pre, yes, no);
    (mount || doc.body).append(card);
    yes.focus();
  });
}
