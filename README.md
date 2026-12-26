# Dellivery NDR Rescue

When a cash-on-delivery delivery fails, this app messages the customer in their language, agrees a fix, writes it to Dellivery's TMS, and lets the ops desk watch and take over.

- **Live app:** TODO
- **Design:** [ARCHITECTURE.md](ARCHITECTURE.md). **Scope and metrics:** [docs/discovery.md](docs/discovery.md)

## Try it
1. Open `/ops` and sign in with the test login: TODO.
2. Open a conversation and follow its customer chat link in another tab.
3. Reply as the customer, for example "Deliver tomorrow evening", then "Yes, correct". Watch the timeline update.
4. Press **Take over** to reply as a person.

## Run it locally
You need Node 22 or newer and a Postgres database (a free Neon one works).
```
npm install
cp .env.example .env     # fill in DATABASE_URL, the ops login and SESSION_SECRET
npm run dev              # tables are created on start
npm test                 # needs no database, keys or network
```

## Test hooks
On when `EVAL_HOOKS_ENABLED=true`.
```
POST /api/eval/conversations                {"awb","tms_api_key"} -> {"conversation_id","messages":[{"text"}]}
POST /api/eval/conversations/{id}/messages  {"text"}              -> {"messages":[{"text"}]}
```
The second call answers after any TMS write has finished, or after about 25 seconds if the TMS stays down. In that case the write is kept and retried.

## Feature status
TODO: fill in after testing the live link.

## AI usage log
TODO: Viri to confirm. Draft: built with Claude (Claude Code). Claude proposed the design and drafted the code, tests and docs. Viri chose the stack and scope, and reviewed and approved each function before it was committed.
