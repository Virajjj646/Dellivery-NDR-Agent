// The only agent file the server uses. Plain data in, plain data out: no database and no TMS here.
import { understand, foundSomething, isOptOut } from "./understand.js";
import { decide, decideAfterWrite, newState, askedFor, openQuestion } from "./decide.js";
import { say, greeting } from "./templates.js";
import { detectLanguage } from "./words.js";
import { maskText, isSafeForLlm } from "./mask.js";
import { askLlm } from "./llm.js";
import { brandConfig } from "./brands.js";

export { isOptOut };

export function openingMessage(conversation, now) {
  const language = allowedLanguage(conversation.language, conversation.brand);
  const state = newState();
  const names = [greeting(conversation.brand), "intro", `ask_${conversation.reason_code}`, "stop_hint"];
  return { text: speak(names, { conversation, state, language, now }), language, state };
}

// Sent once. The server decides when, and hands the chat to ops if there is still no reply.
export function reminderMessage(conversation, now) {
  const { state, language } = conversation;
  const question = openQuestion(state, conversation.reason_code);
  return { text: speak(["reminder", question, "stop_hint"], { conversation, state, language, now }) };
}

export async function handleMessage({ conversation, text, now, checkPincode, askLlm: ask = askLlm }) {
  const state = conversation.state ?? newState();
  const language = allowedLanguage(detectLanguage(text, conversation.language), conversation.brand);
  let facts = understand(text, { expect: state.expect, asked: askedFor(state, conversation.reason_code), now });
  let llmCalls = [];

  if (!foundSomething(facts) && !state.expect && isSafeForLlm(text)) {
    const answer = await ask(maskText(text, conversation), now);
    facts = { ...facts, ...answer.facts };
    llmCalls = answer.calls;
  }

  const pincode = facts.address.pincode ? await lookUp(facts.address.pincode, checkPincode) : null;
  const next = decide({ conversation, state, facts, pincode, now });
  return {
    replies: toReplies(next, { conversation, language, now }),
    language,
    state: next.state,
    status: next.status,
    action: next.action,
    events: next.events,
    llm_calls: llmCalls,
  };
}

export function afterWrite({ conversation, action, result, now }) {
  const next = decideAfterWrite({ conversation, state: conversation.state, action, outcome: result.status, now });
  const replies = toReplies(next, { conversation, language: conversation.language, now });
  return { replies, state: next.state, status: next.status };
}

// If the check is down we carry on: the TMS checks the pincode again when we write the address.
async function lookUp(pincode, checkPincode) {
  try {
    return await checkPincode(pincode);
  } catch {
    return null;
  }
}

function allowedLanguage(language, brand) {
  const { languages } = brandConfig(brand);
  return languages.includes(language) ? language : languages[0];
}

const speak = (names, context) => names.map((name) => say(name, context)).join(" ");
const toReplies = (next, context) => (next.templates.length ? [speak(next.templates, { ...context, state: next.state })] : []);
