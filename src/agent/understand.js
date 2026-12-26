// Turns one customer message into a small object of facts. No decisions here, and no LLM.
import * as w from "./words.js";
import { readDayAndSlot } from "./dates.js";
import { readAddress } from "./address.js";

export function isOptOut(text) {
  if (w.has(w.normalise(text), w.STOP_PHRASES)) return true;
  // "STOP" must be a whole sentence: "near bus stop" and "stop wasting my time" are not opt-outs.
  return text.split(/[.,!?।\n]/).some((sentence) => {
    const words = w.normalise(sentence).replace(/^( stop)+ $/, " stop "); // "STOP STOP STOP"
    return w.STOP_ALONE.includes(words) || w.STOP_ALONE_TAMIL.some((stop) => words.startsWith(stop) && !words.trim().includes(" "));
  });
}

export function understand(text, { expect, asked, now }) {
  const address = readAddress(text, isOnlyAnAnswer(text, now) ? expect : null);
  const words = w.remove(w.normalise(address.rest), w.IGNORE);
  const withoutMoney = w.remove(words, w.DISCOUNT); // so "paisa wapas" is not read as "wapas" (return)
  const wantsPerson = w.has(words, w.WANTS_PERSON) || (w.has(words, w.AGENT_ALONE) && !words.trim().includes(" ")); // we tell them to reply AGENT
  const when = readDayAndSlot(address.rest, now, asked);
  return {
    opt_out: isOptOut(text),
    abuse: w.has(words, w.ABUSE),
    discount: w.has(words, w.DISCOUNT),
    human: wantsPerson || (w.has(words, w.HUMAN) && !when.date && !address.line1),
    info: w.has(words, w.INFO),
    thanks: w.has(words, w.THANKS),
    yes: w.has(withoutMoney, w.YES) || /👍|👌|✅/u.test(text),
    no: w.has(withoutMoney, w.NO),
    address: pickAddress(address),
    ...when, // date and slot
    ...readIntent(withoutMoney),
  };
}

// We asked "which landmark?". Take the reply as the landmark unless the customer clearly said something else.
function isOnlyAnAnswer(text, now) {
  const words = w.normalise(text);
  const other = [w.STOP_PHRASES, w.WANTS_PERSON, w.HUMAN, w.ABUSE, w.DISCOUNT, w.INFO].some((phrases) => w.has(words, phrases));
  return !other && !readIntent(words).intent && !readDayAndSlot(text, now).date && !w.YES.includes(words);
}

const pickAddress = ({ line1, landmark, pincode, bad_pincode }) => ({ line1, landmark, pincode, bad_pincode });

// What the customer wants, and whether they were firm about it ("cancel") or soft ("don't want it").
function readIntent(words) {
  const isFamily = w.has(words, w.FAMILY);
  if (w.has(words, w.DONT_CANCEL)) return { intent: "deliver" };
  if (w.has(words, w.ADDRESS_WRONG)) return { intent: "address" };
  if (w.has(words, w.NEVER_ORDERED)) return { intent: isFamily ? "unsure" : "rto", reason: "Customer says not ordered", firm: true };
  if (w.has(words, w.RETURN)) return { intent: "rto", reason: "Customer asked to return", firm: true };
  if (w.has(words, w.DONT_WANT)) return { intent: "rto", reason: "Customer no longer wants it", firm: false };
  if (isFamily && / order| ऑर्डर| ஆர்டர்/.test(words)) return { intent: "unsure" };
  if (w.has(words, w.CANT_PAY_ONLINE)) return { intent: "deliver" };
  if (w.has(words, w.PAY_ONLINE)) return { intent: "prepaid" };
  if (w.has(words, w.NO_CASH)) return { intent: "no_cash" };
  if (w.has(words, w.DELIVER)) return { intent: "deliver" };
  return { intent: null };
}

// Did plain code get anything useful out of the message?
export function foundSomething(facts) {
  const { line1, landmark, pincode, bad_pincode } = facts.address;
  const flags = facts.opt_out || facts.abuse || facts.discount || facts.human || facts.info || facts.thanks || facts.yes || facts.no;
  return Boolean(flags || facts.intent || facts.date || facts.slot || line1 || landmark || pincode || bad_pincode);
}
