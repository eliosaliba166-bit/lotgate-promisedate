# Changelog

Versioning: `MAJOR.MINOR.PATCH` in `package.json`. A change that makes an existing test vector give a different answer is a MAJOR change and is written down here with the reason.

## 0.2.0 (2026-12-19)
- Added `TextGuard` (emails, phone numbers, street addresses, third-party names in free text; fixed patterns, says it is a heuristic).
- Added the yes/no/unknown/withheld answers with a daily cap and a probing test (a 30-question attack learns at most five bits a day).
- Added the turn check (claimed change that did not happen; numbers no reply contains).
- Added `check.mjs` (one command), `PUBLISHING.md` and this changelog.

## 0.1.0
- Starter kit: consent card, egress guard, caps, ledger, receipt, bridge helper, example desk.
