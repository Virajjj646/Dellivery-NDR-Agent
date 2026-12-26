# Discovery note: Dellivery NDR rescue pilot

Sources: Ritu's client brief, the kick-off call, 2,000 sample NDRs and 300 sample conversations.

## The problem
About 18% of cash-on-delivery shipments fail on the first attempt (an NDR). When nobody fixes the reason, the parcel is returned (an RTO), which costs the brand ₹150 to ₹200 in freight. The desk reaches about 35% of customers, usually after the parcel is already marked for return. The problem is mostly **speed and reach**.

## Users
| User | Needs |
|---|---|
| Customer | A quick fix in their own language, without a phone call |
| NDR desk (40 people, led by Fatima) | To see every conversation and take over the hard ones |
| Ritu, Head of Last-Mile Operations | Rescue numbers, cost per rescue, no false promises |
| Karan, TMS engineer | An integration that respects his limits and never double-books |
| Courier | A correct slot and address on the next run |

## Process today
Attempt fails → NDR appears in the TMS → an agent calls from a spreadsheet → about 65% are not reached → RTO.

**With the pilot:** attempt fails → we read the NDR → the customer gets a chat message → they confirm a fix → the TMS is updated → the courier sees it on the next run. The desk handles exceptions.

## What the data shows
| Failure reason | Share of 2,000 NDRs | First thing we ask |
|---|---|---|
| Customer not reachable | 38% | When should we come? |
| Address issue | 23% | House number, landmark, pincode |
| Future delivery requested | 14% | Which day and slot? |
| Refused | 13% | Do you still want it? |
| Cash not ready | 12% | Pay online instead? |

## Success metrics
| Metric | Today | 4-week target | How we measure it |
|---|---|---|---|
| RTO rate, pilot brands | 31% | below 24% | Returned ÷ shipped, from the TMS |
| Re-attempt success | not given | above 70% | Delivered ÷ re-attempts we booked |
| Median time to resolve | not given | under 2 hours | NDR received to TMS update accepted |
| Contacted within 30 minutes | about 35% reached, late | every customer | Failed attempt to first message |
| Duplicate re-attempts | has happened | 0 | TMS bookings per NDR |
| AI cost per rescue | – | under ₹10 | LLM cost ÷ rescued shipments |

The console shows **rescued**, meaning the TMS accepted a fix. That is an early signal, not a delivery. RTO rate and re-attempt success need delivery results over several weeks.

**Week 1:** contacted within 30 minutes, reply rate by language, share of proposals customers correct, duplicate bookings, hand-offs to ops, opt-out rate. We would also read 50 conversations by hand.

## Scope
**In:** reading NDRs by polling, with the webhook as a hint. Chat in English, Hinglish, Hindi and Tamil. New slot, corrected address, prepaid switch, return and opt-out. One reminder, then the desk. Ops console with takeover, timeline and metrics.

**Out, and why:**
- **Real WhatsApp:** business approval takes longer than the pilot. We use a web chat with the same flow.
- **Voice calls:** they cost money and need call-consent rules.
- **Collecting payments:** the TMS already sends the payment link.
- **Refunds and discounts:** nobody may promise them, so the agent has no such action.
- **Changing a booked re-attempt:** this goes to the desk, because a second booking penalises the courier.
- **Separate desk logins:** one shared login is enough for a pilot, not for production.

## Risks
| Risk | What we do |
|---|---|
| The TMS saves a write but its reply is lost, so a retry books twice | One idempotency key per write, reused on every retry, plus a database rule allowing one live re-attempt |
| The TMS is down | Writes are saved first and retried. The customer hears "booked" only after the TMS accepts |
| The agent misunderstands | It repeats the plan back and writes only after a "yes" |
| False promises | Replies are fixed templates. The LLM only labels messages |
| Phone or address leaks to an AI provider | Both are masked before any LLM call. Free AI plans may use data for training, so production needs a paid contract |
| Messaging someone who said STOP | We stop at once, even if the TMS opt-out call is still retrying |
| Spam complaints | One reminder at most |

## Open questions for Dellivery
1. When does the TMS switch a shipment to RTO, and does our update stop it?
2. What hours may we message customers?
3. Which brands join the pilot, and what is each one's current RTO rate?
4. Can we read delivery results, to measure re-attempt success?
