import { test } from "node:test";
import assert from "node:assert/strict";
import { handleMessage, afterWrite, openingMessage, reminderMessage, isOptOut } from "../src/agent/agent.js";
import { templates } from "../src/agent/templates.js";
import { maskText, isSafeForLlm } from "../src/agent/mask.js";
import { askLlm, toFacts } from "../src/agent/llm.js";
import { config } from "../src/config.js";

const NOW = new Date("2026-12-22T04:30:00Z"); // Tuesday 10:00 IST
const base = { brand: "Plum", reason_code: "CUSTOMER_NOT_REACHABLE", courier_remark: "", language: "en", customer_name: "Kavya Sharma", cod_amount: 399, status: "active", address: { line1: "108, Civil Lines", city: "Mumbai", pincode: "400013" } };
const start = (changes = {}) => { const c = { ...base, ...changes }; return { ...c, state: openingMessage(c, NOW).state }; };
const noLlm = async () => ({ facts: null, calls: [] });
const served = async () => ({ serviceable: true, city: null });
const send = async (conversation, text, extra = {}) => {
  const next = await handleMessage({ conversation, text, history: [], now: NOW, checkPincode: served, askLlm: noLlm, ...extra });
  Object.assign(conversation, { state: next.state, status: next.status, language: next.language });
  return next;
};
const finish = (conversation, action, status) => {
  const after = afterWrite({ conversation, action, result: { status }, now: NOW });
  Object.assign(conversation, { state: after.state, status: after.status });
  return after;
};

test("nothing is written before the customer confirms", async () => {
  const c = start();
  assert.equal((await send(c, "tomorrow evening")).action, null);
  assert.deepEqual((await send(c, "yes")).action, { type: "reattempt", payload: { date: "2026-12-23", slot: "evening", note: "Confirmed by customer on chat" } });
});

test("while a write is pending we never say booked and never write twice", async () => {
  const c = start();
  await send(c, "tomorrow evening");
  const { action } = await send(c, "yes");
  assert.match(finish(c, action, "pending").replies[0], /system is slow/);
  assert.equal((await send(c, "yes")).action, null);
  assert.deepEqual(finish(c, action, "pending").replies, []);
  assert.match(finish(c, action, "done").replies[0], /Booked/);
  assert.equal(c.status, "resolved");
});

test("a rejected address asks for the pincode again, a rejected booking goes to ops", async () => {
  const c = start({ reason_code: "ADDRESS_ISSUE" });
  await send(c, "Flat 5, Lake View, near Big Bazaar, 400021");
  assert.match(finish(c, (await send(c, "yes")).action, "rejected").replies[0], /do not deliver to that pincode/);
  const d = start();
  await send(d, "tomorrow evening");
  finish(d, (await send(d, "yes")).action, "rejected");
  assert.equal(d.status, "needs_human");
});

test("a yes that arrives after the slot has passed is asked again", async () => {
  const c = start();
  await send(c, "today morning");
  const late = await send(c, "yes", { now: new Date("2026-12-22T08:30:00Z") });
  assert.equal(late.action, null);
  assert.match(late.replies[0], /already passed/);
});

test("a pincode lookup that fails does not block the customer", async () => {
  const c = start({ reason_code: "ADDRESS_ISSUE" });
  const next = await send(c, "Flat 5, Lake View, near Big Bazaar, 400021", { checkPincode: async () => { throw new Error("down"); } });
  assert.match(next.replies[0], /Is that correct/);
});

test("STOP works, but anger and places do not count as STOP", () => {
  for (const text of ["STOP", "stop!!", "Stop stop stop", "please stop messaging me", "मैसेज बंद करो", "நிறுத்து"]) assert.equal(isOptOut(text), true, text);
  for (const text of ["stop wasting my time", "near bus stop", "stop the delivery", "don't stop", "non-stop"]) assert.equal(isOptOut(text), false, text);
});

test("every template exists in four languages and none promises money", () => {
  for (const [name, versions] of Object.entries(templates)) {
    assert.deepEqual(Object.keys(versions).sort(), ["en", "hi", "hinglish", "ta"], name);
    assert.doesNotMatch(versions.en, /refund|discount|free|% off/i, name);
  }
});

test("the reminder repeats the open question", async () => {
  const c = start();
  await send(c, "tomorrow evening");
  assert.match(reminderMessage(c, NOW).text, /Wednesday 23 December, evening/);
});

test("personal details are masked, and addresses never go to the LLM", async () => {
  const masked = maskText("I am Kavya, call 98765 43210 or kavya@okaxis, order 400021", base);
  assert.doesNotMatch(masked, /Kavya|98765|43210|okaxis|400021/i);
  assert.equal(isSafeForLlm("Sunrise Apartments, Link Road"), false);
});

test("the LLM gets masked text only when plain code found nothing", async () => {
  const seen = [];
  const ask = async (text) => { seen.push(text); return { facts: null, calls: [] }; };
  const c = start();
  await send(c, "tomorrow evening", { askLlm: ask });
  await send(start(), "Kavya bought elsewhere", { askLlm: ask });
  assert.deepEqual(seen, ["[NAME] bought elsewhere"]);
});

test("an LLM label only leads to a question, never to a write", async () => {
  const c = start();
  const ask = async () => ({ facts: toFacts({ label: "rto", day: "none", slot: "none" }, NOW), calls: [] });
  const next = await send(c, "bought elsewhere already", { askLlm: ask });
  assert.equal(next.action, null);
  assert.match(next.replies[0], /return the parcel/);
});

const groqSays = (label, day, slot) => new Response(JSON.stringify({
  choices: [{ message: { content: JSON.stringify({ label, day, slot }) } }],
  usage: { prompt_tokens: 100, completion_tokens: 20 },
}));

test("when the first Groq model is busy the second one answers", async () => {
  config.groqApiKey = "test";
  const models = [];
  const answers = [new Response("busy", { status: 429 }), groqSays("deliver", "tomorrow", "evening")];
  const { facts, calls } = await askLlm("hello", NOW, async (url, { body }) => {
    models.push(JSON.parse(body).model);
    return answers.shift();
  });
  assert.deepEqual(models, ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  assert.equal(facts.date, "2026-12-23");
  assert.equal(calls.length, 1);
});

test("an answer outside our lists is thrown away", async () => {
  config.groqApiKey = "test";
  const { facts } = await askLlm("hello", NOW, async () => groqSays("promise_refund", "none", "none"));
  assert.equal(facts, null);
});

test("with no Groq key, or Groq down, the agent asks a question instead of failing", async () => {
  config.groqApiKey = "";
  assert.equal((await askLlm("hello", NOW, () => assert.fail("must not call"))).facts, null);
  config.groqApiKey = "test";
  const down = (text, now) => askLlm(text, now, async () => { throw new Error("down"); });
  const next = await send(start(), "bought elsewhere already", { askLlm: down });
  assert.match(next.replies[0], /Which day/);
});

test("a return is never followed by a re-attempt, or the other way round", async () => {
  for (const [first, second] of [["cancel it", "tomorrow evening"], ["tomorrow evening", "cancel it"]]) {
    const c = start();
    await send(c, first);
    finish(c, (await send(c, "yes")).action, "done");
    assert.equal((await send(c, second)).action, null);
    assert.equal(c.status, "needs_human");
    assert.equal((await send(c, "yes")).action, null);
  }
});

test("the reminder asks the question that is still open, in the customer's language", async () => {
  const silent = start({ reason_code: "CUSTOMER_REFUSED" });
  assert.match(reminderMessage(silent, NOW).text, /deliver it again, or return it/);
  const noSlot = start({ reason_code: "CUSTOMER_REFUSED", language: "hi" });
  await send(noSlot, "come tomorrow");
  assert.match(reminderMessage(noSlot, NOW).text, /What time suits you on Wednesday 23 December/);
  const noPincode = start({ reason_code: "ADDRESS_ISSUE" });
  await send(noPincode, "Flat 5, Lake View, near Big Bazaar, pincode 40002");
  assert.match(reminderMessage(noPincode, NOW).text, /6-digit pincode/);
});

test("a bare number is a day when we asked for a day, and a time when we asked for a time", async () => {
  const c = start();
  assert.match((await send(c, "24")).replies[0], /What time suits you on Thursday 24 December/);
  assert.match((await send(c, "5")).replies[0], /Thursday 24 December, evening/);
});

test("asking for a person goes to ops in every language and is never read as wanting delivery", async () => {
  for (const text of ["I want to talk to a person", "AGENT", "kisi se baat karni hai", "मुझे किसी से बात करनी है", "ஒருவரிடம் பேச வேண்டும்"]) {
    const next = await send(start(), text);
    assert.equal(next.status, "needs_human", text);
    assert.equal(next.action, null);
  }
});
