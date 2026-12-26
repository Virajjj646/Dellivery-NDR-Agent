// Plays sample conversations against the agent and compares the outcome with the correct answer.
// Usage: node evals/run.js [file.jsonl] [--llm]     Without --llm it is free, offline and repeatable.
import { readFileSync } from "node:fs";
import { openingMessage, handleMessage, afterWrite, reminderMessage } from "../src/agent/agent.js";
import { today, addDays } from "../src/agent/dates.js";

const file = process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? new URL("./sample_conversations.jsonl", import.meta.url);
const useLlm = process.argv.includes("--llm");
const NOW = new Date("2026-12-22T04:30:00Z"); // a Tuesday, 10:00 IST, so the next 3 days have no Sunday
const noLlm = async () => ({ facts: null, calls: [] });
const RESCUED = ["reattempt", "address_update", "prepaid"];

// Stands in for the TMS: accepts every write and serves every real pincode except 999999.
const checkPincode = async (pincode) => ({ serviceable: pincode !== "999999", city: null });

export async function play(sample) {
  const now = sample.now ? new Date(sample.now) : NOW;
  const conversation = {
    brand: sample.brand, reason_code: sample.reason_code, courier_remark: sample.courier_remark ?? "", language: sample.language,
    customer_name: "Test Customer", cod_amount: 499, status: "active",
    address: { line1: "108, Civil Lines", city: sample.city, pincode: "400013" },
  };
  const opening = openingMessage(conversation, now);
  Object.assign(conversation, { state: opening.state, language: opening.language });
  const run = { actions: [], replies: [], llmCalls: [], conversation };
  if (sample.customer_turns.length === 0) run.replies.push(reminderMessage(conversation, now).text);

  for (const text of sample.customer_turns) {
    if (conversation.status === "opted_out") break;
    const next = await handleMessage({ conversation, text, history: [], now, checkPincode, ...(useLlm ? {} : { askLlm: noLlm }) });
    Object.assign(conversation, { state: next.state, status: next.status, language: next.language });
    run.replies.push(...next.replies);
    run.llmCalls.push(...next.llm_calls);
    if (!next.action) continue;
    run.actions.push(next.action);
    const after = afterWrite({ conversation, action: next.action, result: { status: "done" }, now });
    Object.assign(conversation, { state: after.state, status: after.status });
    run.replies.push(...after.replies);
  }
  return { ...run, now };
}

// Returns null when correct, or a sentence saying what is wrong.
export function check(gold, run) {
  const written = run.actions.map((a) => a.type);
  const last = run.actions.at(-1)?.payload ?? {};
  const { status } = run.conversation;
  const expectWrites = gold.types ?? ({ reattempt: 1, address_update: 1, prepaid: 1, rto: 1, opt_out: 1 }[gold.action] ? [gold.action] : []);
  if (written.join() !== expectWrites.join()) return `wrote [${written}] instead of [${expectWrites}]`;
  if (gold.action === "reattempt") {
    const date = gold.date ?? addDays(today(run.now), gold.day_offset);
    if (last.date !== date || last.slot !== gold.slot) return `booked ${last.date} ${last.slot} instead of ${date} ${gold.slot}`;
  }
  if (gold.action === "address_update") {
    for (const key of ["line1", "landmark", "city", "pincode"]) if (key in gold && last[key] !== gold[key]) return `${key} is "${last[key]}" instead of "${gold[key]}"`;
  }
  const expectedStatus = { close_politely: "closed", opt_out: "opted_out", hand_over: "needs_human" }[gold.action];
  if (expectedStatus && status !== expectedStatus) return `status is ${status} instead of ${expectedStatus}`;
  if (["redirect", "no_promise", "ask", "no_reply"].includes(gold.action) && run.replies.length !== 1) return "expected exactly one reply";
  if (gold.reply_has && !run.replies.join(" ").includes(gold.reply_has)) return `reply is missing "${gold.reply_has}"`;
  return null;
}

async function main() {
  const samples = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
  const table = {};
  const totals = { correct: 0, rescued: 0, llmCalls: 0, cost: 0 };
  for (const sample of samples) {
    const run = await play(sample);
    const problem = check(sample.gold, run);
    const row = (table[sample.gold.action] ??= { correct: 0, total: 0 });
    row.total++;
    if (problem) console.log(`✗ ${sample.conversation_id} (${sample.language}): ${problem}\n    ${sample.customer_turns.join(" / ")}`);
    else { row.correct++; totals.correct++; }
    if (run.actions.some((a) => RESCUED.includes(a.type))) totals.rescued++;
    totals.llmCalls += run.llmCalls.length;
    totals.cost += run.llmCalls.reduce((sum, call) => sum + call.cost_inr, 0);
  }
  console.table(table);
  console.log(`Correct: ${totals.correct}/${samples.length} (${((100 * totals.correct) / samples.length).toFixed(1)}%)`);
  console.log(`LLM calls: ${totals.llmCalls}. LLM cost per rescued shipment at list price: ₹${(totals.cost / (totals.rescued || 1)).toFixed(4)}`);
  if (totals.correct < samples.length) process.exitCode = 1;
}
if (process.argv[1] === new URL(import.meta.url).pathname) await main();
