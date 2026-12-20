# Build your partner site in one hour

The times are a plan, not a measurement: nobody has timed a first-time user with this kit.

## 0:00 Decide what crosses the wire (10 min)
Write two short lists on paper.
1. **What the other site needs to answer.** Example: a pallet id.
2. **What you will keep from its reply.** Example: `pallet` and `tempBand`. Everything else is dropped.
Anything private (names, costs, emails, exact loads) never goes in a request. Put those field names in the `EgressGuard` list.

## 0:10 Copy the kit (5 min)
Copy `src/` into your project. Copy the organisers' runtime (`cognizant-ai-labs/agentic-web`) onto your own origin, unchanged.

## 0:15 Write your `gated()` (15 min)
Start from `example/flow.js`. It does four things in order:
1. Build the exact request text.
2. Ask the visitor with `consentCard` (or your own card). Decline means: record `decline`, send nothing.
3. Record the decision in the `ConsentLog`.
4. Call `requestOnce({ bridgeUrl, name, args, Client })`.

`Guards.install` then puts the egress check first (a leak is never counted or sent) and the daily cap second.

## 0:30 Decide, and never guess (10 min)
After the reply, `AnswerBook.reduce(reply, KEEP)` keeps only your listed fields. Check them (right id, allowed values). If a partner was skipped, blocked, capped or answered oddly, return HOLD with the reason in plain words. Do not fill a gap with a guess.

## 0:40 Receipt and ledger (5 min)
`Receipt.make({ result, entries })` gives a hash-chained record. Change `Receipt.FORMAT` to your own name. Add the decision to the `Ledger` so the visitor can undo, export or delete it.

## 0:45 Tests (10 min)
Copy `test/starter.test.mjs` and change the names. Keep these four: allow, decline (nothing sent), a private field blocked before the card, a wrong partner answer gives HOLD.

## 0:55 Say what you did not measure (5 min)
On your page, label demo data as demo data, and write "not measured" next to anything you did not measure: users, adoption, timing with a stranger. Judges and visitors can only trust claims they can check.

## Irreversible steps
If your site can do something that cannot be undone, do it only in the partner's own window, after a confirmation, and refuse it with `StaleGuard` if the plan changed after the card was shown.
