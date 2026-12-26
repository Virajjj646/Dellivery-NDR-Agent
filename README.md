# Dellivery NDR Rescue

When a cash-on-delivery delivery fails, this app messages the customer in their language, agrees a fix, writes it to Dellivery's TMS, and lets the ops desk watch and take over.

- **Live app:** https://dellivery-ndr-agent-t4oh.onrender.com (the first load can take about a minute if the free server was asleep)
- **Design:** [ARCHITECTURE.md](ARCHITECTURE.md). **Scope and metrics:** [docs/discovery.md](docs/discovery.md)

## Try it
1. Open `/ops` and sign in with the test login: username `ops`, password `rescue-demo-2026`. It only opens sandbox data.
2. Open a conversation and follow its customer chat link in another tab.
3. Reply as the customer, for example "Deliver tomorrow evening", then "Yes, correct". Watch the timeline update.
4. Press **Take over** to reply as a person.

## Demo customers
Sandbox customers never reply, so with `DEMO_MODE=true` the live app plays 12 kinds of simulated customer in turn. Each uses a failed delivery from the TMS feed. The console fills up to 200 of them in small batches, then new ones arrive at random times. Only the customer's messages are scripted (`src/demoCases.js`): the agent and the TMS updates are real. These chats are labelled **Demo customer**, and the numbers at the top always show demo and real separately. The last two kinds come up less often, so the list isn't full of chats waiting for a person.

| # | Customer | Language | Ends as |
|---|---|---|---|
| 1 | Was out, names a weekday evening | English | Re-attempt booked |
| 2 | "Parso subah bhej do" | Hinglish | Re-attempt booked |
| 3 | Asks for a date 5 days away, then picks an allowed one | English | Told it is too far ahead, then booked |
| 4 | Asks for a Sunday | Hindi | Offered another day, then booked |
| 5 | Gives a new address with a 5-digit pincode | Hindi | Asked again, then address updated |
| 6 | Had no cash, will pay online | Tamil | Switched to prepaid |
| 7 | "I never ordered this" | Hinglish | Return confirmed |
| 8 | Wants 10% off to accept it | English | No discount promised, then booked |
| 9 | Says STOP | Tamil | Opted out |
| 10 | Is abusive | Hinglish | Closed politely, no TMS update |
| 11 | Asks to talk to a person | English | Needs a person |
| 12 | Never replies | Hindi | One reminder, then needs a person |

With `DEMO_MODE=false` the app contacts every open NDR in the feed.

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
Last checked on the live app and the real TMS sandbox on 26 December 2026, unless a row says otherwise.

| Requirement | Status |
|---|---|
| M1 Discovery note | Done: [docs/discovery.md](docs/discovery.md) |
| M2 TMS client: retries, rate limit, pagination, idempotent writes | Done. A lost TMS response is covered by automated tests |
| M3 Agent: every failure reason, four languages, confirms before writing | Done. The one reminder is covered by automated tests |
| M4 Write-back and timeline | Done: re-attempt, address, prepaid, return and opt-out |
| M5 Ops console: list, filters, takeover, metrics | Done |
| M6 Safety: masking, no refund or discount promises, STOP | Done |
| G1 Evals on the 300 samples, and cost per rescue | Done: `node evals/run.js`. Cost is counted only when the LLM is used |
| G2 Settings per brand | Done in code: `src/agent/brands.js`. There is no screen for it |
| Bonus: pincode check, Hindi and Tamil script | Done |
| Bonus: voice calls | Not built |

**Known limits:** all chats are on a web page, not real WhatsApp. The TMS webhook route exists, but polling does the work and the webhook has not been tested with the real TMS. The free server sleeps after 15 idle minutes.

## AI usage log
| Tool | Used for |
|---|---|
| Claude (Claude Code) | Proposed the design and drafted the code, tests and docs |
| Viri | Chose the stack and scope, and approved the code group by group before pushing it |
