# LotGate and PromiseDate: partner sites with the visitor in control

Two small demo "desks" for a goods-in inspector and a small shop, built for the Cognizant Agentic Web challenge. Each desk asks partner sites for answers, shows the exact text of every call on a card first, and decides with plain code. MIT licence. All data is invented demo data.

![LotGate desk first screen, 1280 px](docs/lotgate-first-screen.png)

*The first screen of the LotGate desk: one button, then the result. Screenshot from our own build on 2026-12-19.*

## A fictional person, to show the idea

Rana is an invented goods-in inspector (a fictional persona, not a real user and not a quote). At 08:10 a pallet of bolts is on the dock. She has a lot number and a count of bad pieces from her sample, and the supplier is waiting. The desk asks the supplier and a statistics site, each only after she presses Allow, and then code works out ACCEPT, REJECT or HOLD with the numbers shown. No one has used this in a real plant: use by others is not measured.

## Run the checks (about 10 seconds)

You need Node 20 or newer. There is nothing to install.

```
node check.mjs
```

It runs every test with `node --test` and prints one line: how many passed and how many failed, and exits non-zero on any failure. `node check.mjs --live` also fetches the demo pages and the two public files (needs internet; it only reads).

## What is in it

| Path | What it does |
| --- | --- |
| `src/guards.js` | `EgressGuard` (private field names and secret values), `TextGuard` (emails, phone numbers, street addresses and third-party names in free text; heuristic, says so), `CallCaps`, `Ledger` (decisions, undo, export, delete), `StaleGuard`, `AnswerBook`, `Guards.install`. |
| `src/supplier-yesno.js` | Structured questions answered with only yes, no, unknown or withheld, with a daily cap per lot. |
| `src/supplier-data.js` | The invented demo lots the yes/no answers use. |
| `src/model-path.js` | The function-call loop and the turn check (a claimed change that did not happen, numbers that no partner reply contains). |
| `src/intake-nl.js` | A fixed-pattern parser for one plain sentence (not an AI). |
| `src/drift-core.js` | A small closed mapping language and the code check that verifies a proposed field mapping against known facts. |
| `src/consent-card.js`, `consent-log.js`, `receipt.js`, `bridge.js` | The starter-kit pieces: card, visible log, hash-chained receipt, one read-only call. |
| `test/` | All tests. `GUIDE.md` shows how to build your own partner site. |

![The text guard blocking an invented leak in the intake box](docs/lotgate-blocked-text.png)

*The intake box with an invented name and phone number typed in: the text guard blocks it before it is read, and names only the kind. Our own build, 2026-12-19.*

![Yes or no questions to the supplier with a daily cap](docs/lotgate-yes-no.png)

*The yes/no page: a different date each time, until the daily cap withholds the answer. Our own build, 2026-12-19.*

## Run your own (5 steps)

1. Copy this folder. 2. Edit the invented lots in `src/supplier-data.js` (or point the desk at your own data). 3. Run `node check.mjs`. 4. Host the files on any static host. 5. Run the organisers' site checker against your URL.

The longer walk-through is in `GUIDE.md`; how the owner publishes this folder is in `PUBLISHING.md`.

## What changes on Monday, and what is checked (2026-12-20)

- **Steps.** Our own description of the manual goods-in routine is 6 steps (assumed, not measured); the desk does the same job in 3 clicks in our scripted walk in a fresh browser. A script, not a stranger, and not a time saved in a real plant.
- **Use it in your own site.** The statistics site behind the desk answers one read-only call, and the copy-paste snippet is on its developers page (https://lotgate-oracle.pages.dev/developers.html). We ran that exact snippet from a page on a different origin (a local web server, not our site): it imported the runtime by URL from the live site, made the call after a button press and got an answer that matched our own exact calculation. Our own plan widget (https://lotgate-plan-widget.pages.dev) does the same on its own address, in English and Arabic. We control all of these origins, so this shows it works across origins, not that anyone else uses it.
- **A real site we did not build.** On 2026-12-20 a real browser pressed Allow on the desk's own consent card and made one read-only call to another entrant's public site; it answered in about 4 seconds. Its answer is shown as its claim and is not used in the decision. Its uptime is not measured.
- **How big could the audience be?** Public numbers only: about 602,000 quality control inspector jobs (https://www.bls.gov/ooh/production/quality-control-inspectors.htm) and about 365,100 industrial engineer jobs (https://www.bls.gov/ooh/architecture-and-engineering/industrial-engineers.htm) in the US in 2025, US Bureau of Labor Statistics, checked 2026-12-17. These count jobs; they do not show who uses acceptance sampling. We have no measured users.

## Limits (calm and plain)

- The agent runtime is not in this folder. Copy it unchanged from the organisers' repository (`cognizant-ai-labs/agentic-web`).
- The yes/no cap is per browser per day. A static demo site still publishes its data, and the cap lives in browser storage (blocked storage or a changed clock resets it): the hold limits in `supplier-yesno.js` are in the file, so the cap shows the interface and the discipline, not secrecy. A real supplier would keep the limit on its server.
- The text guard uses fixed patterns. It can miss a leak (a name with no cue, a spelled-out number) and it can block a harmless text. It is not a complete privacy filter.
- The turn check reads wording. It does not know whether a claim is true.
- A receipt is a hash chain: it shows the record was not changed after it was made, not who made it.
- A model never decides on these desks. Code does. A real model run needs a visitor's own key; model runs recorded earlier are labelled "recorded, not live".
- Not measured: use by anyone other than the authors, a screen reader, any model on the yes/no questions.

## Licence

MIT, see `LICENSE`.
