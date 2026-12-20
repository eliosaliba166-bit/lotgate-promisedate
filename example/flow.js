// Minimal example desk: asks ONE fictional partner for a short answer, behind a consent card and the guards.
// DEMO DATA. The partner, its answers and the "ship or hold" rule are invented for this example.
import { ConsentLog } from "../src/consent-log.js";
import { EgressGuard, CallCaps, Ledger, Guards, AnswerBook } from "../src/guards.js";
import { Receipt } from "../src/receipt.js";
import { requestOnce } from "../src/bridge.js";

export class DeskHold extends Error {
  constructor(reason, peer, code) { super(reason); this.peer = peer; this.code = code; }
}

export const PARTNER = { name: "cold-store", host: "partner.example", bridgeUrl: "https://partner.example/bridge/action-bridge" };
export const KEEP = ["pallet", "tempBand"]; // answers-only: the only fields this desk keeps from the partner's reply

export class ExampleDesk {
  /**
   * @param {{ask:(host:string, request:string)=>Promise<"allow"|"decline">, Client:Function, caps?:CallCaps}} deps
   * ask is the consent card (see src/consent-card.js); Client is the runtime's ActionBridgeClient (or a test double).
   */
  constructor({ ask, Client, caps = new CallCaps({ perPeer: 10, perTopic: 5 }) }) {
    this.ask = ask;
    this.Client = Client;
    this.log = new ConsentLog();
    this.ledger = new Ledger({ log: this.log });
    Guards.install(this, {
      egress: new EgressGuard({ keys: ["email", "phone", "unitCost", "customer"] }),
      caps,
      hold: (reason, peer, code) => new DeskHold(reason, peer, code),
    });
  }

  /** The one place every outgoing call passes: card first, then the real call. Guards wrap this method. */
  async gated(peer, action, args) {
    const request = `${action} ${JSON.stringify(args)}`;
    const decision = await this.ask(PARTNER.host, request);
    if (decision !== "allow") {
      this.log.record({ peer, host: PARTNER.host, request, decision: "decline" });
      const e = new Error("declined"); e.code = "declined"; throw e;
    }
    this.log.record({ peer, host: PARTNER.host, request, decision: "allow" });
    return requestOnce({ bridgeUrl: PARTNER.bridgeUrl, name: action, args, Client: this.Client, appName: "starter-desk" });
  }

  /** Ship or HOLD. Never guesses: a skipped, blocked or odd partner answer gives HOLD with a reason. */
  async decide(pallet) {
    let reply;
    try {
      reply = await this.gated(PARTNER.name, "get_storage_answers", { pallet });
    } catch (error) {
      if (error?.code === "declined") return { verdict: "HOLD", reason: "You skipped the partner, so nothing was sent and the desk does not guess." };
      if (error instanceof DeskHold) return { verdict: "HOLD", reason: error.message };
      return { verdict: "HOLD", reason: "The partner did not answer, so the desk does not guess." };
    }
    const { answers, withheld } = AnswerBook.reduce(reply, KEEP);
    if (answers.pallet !== pallet || !["cold", "ok", "warm"].includes(answers.tempBand)) return { verdict: "HOLD", reason: "The partner's answer looked wrong, so the desk does not guess." };
    const verdict = answers.tempBand === "warm" ? "HOLD" : "SHIP";
    const result = { verdict, pallet, tempBand: answers.tempBand, withheldFields: withheld };
    const receipt = await Receipt.make({ result, entries: this.log.entries });
    this.ledger.add("decision", `${verdict} ${pallet}`, result);
    return { ...result, receipt };
  }
}
