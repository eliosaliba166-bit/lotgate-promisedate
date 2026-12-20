# Publishing this folder as a public repository (for the owner)

Nothing here was published for you. These are the steps you do yourself, in your own account.

1. Run `node check.mjs` in this folder. It must print `OK`.
2. Read `README.md` once. Every statement in it should still be true on the day you publish (the "Limits" section especially). Change the date on the screenshots' captions if you replace them.
3. Create an empty public repository in your own GitHub account (any name, for example `lotgate-promisedate`). Do not tick "add a README": this folder already has one.
4. In this folder run these commands, one at a time:
   - `git init`
   - `git add .`
   - `git commit -m "First public version"`
   - `git branch -M main`
   - `git remote add origin <the address GitHub shows you>`
   - `git push -u origin main`
5. Put the repository link in the Devpost form, in the "Try it out" links, and in the organisers' directory pull request if you open one.
6. Before pushing, search the folder for anything you would not show a stranger: `git grep -n -i -E "password|secret|token|@"` should print only the invented example addresses in the tests (`example.com`).

What is not in this folder on purpose: the organisers' agent runtime (copy it unchanged from their repository onto your own site), any key, any account number, and any build log.
