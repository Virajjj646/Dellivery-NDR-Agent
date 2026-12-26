# Architecture

One Node.js server (Express) serves the API and the pages and runs the background jobs. Postgres (Neon) stores everything.

```mermaid
flowchart LR
  TMS[Dellivery TMS] -->|poll, webhook hint| Jobs[Background jobs]
  Jobs --> Conv[conversations.js]
  Customer[Customer chat] --> Conv
  Tests[Contest test hooks] --> Conv
  Console[Ops console] --> Conv
  Conv <--> Agent[Agent: understand, decide, reply]
  Agent -->|masked text| LLM[Groq]
  Conv <--> DB[(Postgres)]
  Conv --> Outbox[Write-back] -->|same key on every retry| TMS
```

## One customer message
1. `withLock` queues it, so one conversation handles one message at a time.
2. The message is saved.
3. If the customer has opted out, stop. If a person has taken over, stop, unless the message is STOP.
4. The agent returns plain data: replies, new state, and perhaps an action. It has no access to the TMS or the database.
5. One transaction saves the replies, the new state and the planned write (`tms_writes`).
6. The write is sent. Retries reuse the same idempotency key.
7. The customer is told what really happened.

If the TMS is down at step 6, the write stays `pending` and a job tries again later with the same key.

## Data model
```mermaid
erDiagram
  tms_accounts ||--o{ conversations : "key used"
  conversations ||--o{ messages : has
  conversations ||--o{ events : "timeline"
  conversations ||--o{ tms_writes : "outbox"
  conversations ||--o{ llm_calls : "cost"
```
| Rule | Enforced by |
|---|---|
| One conversation per NDR | unique (`tms_account_id`, `ndr_id`) |
| One live re-attempt per NDR | partial unique index `one_live_reattempt` |
| No re-attempt after a return, or after another re-attempt | `blockContradiction` in `conversations.js`, because the TMS accepts both |
| A key is never used for two writes | unique `idempotency_key` |

`status` says who acts next (`active`, `needs_human`, `human`, `resolved`, `closed`, `opted_out`). `outcome` is set only after the TMS accepts a write.

## Background jobs
Every minute while someone is using the app, otherwise every 25 minutes: retry pending writes, send reminders or hand over to ops, read new NDRs, contact new customers.

## Demo mode
With `DEMO_MODE=true`, `demo.js` replaces the full NDR feed. It takes unused NDRs from the feed, 10 a minute up to 200 and then one at random times, and sends scripted customer lines through `receiveCustomerMessage`, the same function a real customer uses. `conversations.demo_case` marks these chats, and the metrics report demo and real separately. The contest test hooks are not affected.

## Trade-offs
| Choice | Gain | Cost |
|---|---|---|
| One server, with the lock and rate limiter in memory | Very little code | A second server would need both in the database or Redis. The unique indexes would still block a double booking |
| Polling as the main source, webhook as a hint | Dropped webhooks cost nothing | New NDRs can take up to 25 minutes to appear when the app is idle |
| Fixed reply templates | The agent cannot promise a refund | Replies sound less natural |
| LLM only labels masked text | Private data stays here, and code makes every decision | Unusual phrasing needs a clarifying question |
| One LLM provider, Groq's free plan | One key and less code | When Groq is down or its free limit is used up, the agent falls back to rules and clarifying questions |
| Pages poll every 5 seconds | No websocket code | Updates can be 5 seconds late |
| TMS keys stored as plain text in our database | Writes can be retried after a restart | Fine for sandbox keys. Production should use a secrets manager |
| One shared ops login | Simple | The timeline cannot say which person took over |
| Jobs slow down when idle | Neon's free hours last the month | Reminders can be up to 25 minutes late |
