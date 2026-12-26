// Plain code decides what happens next. It returns template names, never free text.
import { checkDate, openSlots, allowedDates, addDays } from "./dates.js";
import { joinHouseNumber, dropCity, cityFor } from "./address.js";
import { brandConfig } from "./brands.js";

const ACTION_FOR = { deliver: "reattempt", address: "address_update", prepaid: "prepaid", rto: "rto" };
const MAX_CONFUSED = 3;

export function newState() {
  return {
    topic: null, // what we are fixing: deliver, address, prepaid or rto
    proposal: null, // the action we asked the customer to confirm
    writing: null, // an action the TMS has not answered yet
    done: [], // actions the TMS accepted
    expect: null, // the one address part we just asked for
    date: null, slot: null, reason: null,
    address: { line1: null, landmark: null, pincode: null },
    confused: 0,
  };
}

// What our last question was about, so that a bare "29" is read as a day and a bare "5" as a time.
export function askedFor(state, reasonCode) {
  const topic = state.topic ?? (reasonCode === "ADDRESS_ISSUE" ? "address" : "deliver");
  if (topic === "address" || state.expect) return null;
  return state.date ? "slot" : "day";
}

// The question the customer has not answered yet, for the reminder.
export function openQuestion(state, reasonCode) {
  if (state.proposal) return `confirm_${state.proposal.type}`;
  if (state.expect) return `ask_${state.expect}`;
  if (state.topic === "deliver") return state.date ? "ask_slot" : "ask_day";
  if (state.topic === "address") return state.address.line1 ? "ask_correction" : "ask_address";
  return `ask_${reasonCode}`;
}

// facts come from understand() or the LLM. pincode is { serviceable, city } or null. Order matters: first match wins.
export function decide({ conversation, state: old, facts, pincode, now }) {
  const state = { ...structuredClone(old), expect: null }; // the question we asked has now been answered
  const step = { conversation, state, facts, pincode, now, notes: [] };

  if (facts.opt_out) return result(step, "opted_out", ["opted_out"], { type: "opt_out", payload: {} });
  if (state.writing) return result(step, "active", ["still_saving"]);

  const useful = hasDetails(facts) || facts.intent || (state.proposal && facts.yes);
  if (facts.abuse && !useful) return closePolitely(step);
  if (facts.human && !facts.date && !facts.address.line1) return handOver(step, "Customer asked for a person");
  if (conversation.status === "closed" && !useful) return result(step, "closed", []);
  if (conversation.status === "needs_human" && !useful) return result(step, "needs_human", [...(facts.info ? ["info"] : []), "hand_over"]);

  if (state.proposal && isConfirmed(step)) return confirm(step);
  if (facts.discount) step.notes.push("no_promise");
  if (facts.info) step.notes.push("info");
  if (isFinished(step)) return afterFinished(step);
  if (state.proposal && facts.no && !hasDetails(facts) && !facts.intent) return rejectProposal(step);

  remember(step);
  return nextStep(step);
}

const hasDetails = ({ date, slot, address }) =>
  Boolean(date || slot || address.line1 || address.landmark || address.pincode || address.bad_pincode);

// A yes counts only when the message does not also change something.
function isConfirmed({ state, facts }) {
  const { proposal } = state;
  if (proposal.type === "rto" && facts.intent === "rto" && facts.firm) return true; // "if they insist, we mark RTO"
  if (!facts.yes || facts.no || facts.discount) return false;
  const sameDay = !facts.date || facts.date === proposal.payload.date;
  const sameSlot = !facts.slot || facts.slot === proposal.payload.slot;
  const { line1, landmark, pincode, bad_pincode } = facts.address;
  const sameAddress = !bad_pincode && [line1, landmark, pincode].every((part) => !part || Object.values(proposal.payload).includes(part));
  const sameIntent = !facts.intent || ACTION_FOR[facts.intent] === proposal.type
    || (facts.intent === "deliver" && proposal.type !== "rto")
    || (facts.intent === "no_cash" && proposal.type === "prepaid")
    || (facts.intent === "address" && proposal.type === "address_update");
  return sameDay && sameSlot && sameAddress && sameIntent;
}

// The only place that turns a proposal into an action.
function confirm(step) {
  const { state, now } = step;
  const { type, payload } = state.proposal;
  const isStale = type === "reattempt" && (checkDate(payload.date, now) !== "ok" || !openSlots(payload.date, now).includes(payload.slot));
  if (isStale) {
    remember(step); // the day or slot passed while we waited, so ask again
    return nextStep(step);
  }
  state.proposal = null;
  state.writing = type;
  return result(step, "active", [], { type, payload });
}

function rejectProposal(step) {
  const { state } = step;
  const wasAddress = state.proposal.type === "address_update";
  state.proposal = null;
  if (wasAddress) return result(step, "active", ["ask_correction"]);
  Object.assign(state, { topic: "deliver", date: null, slot: null });
  return result(step, "active", ["ask_day"]);
}

function closePolitely(step) {
  step.state.proposal = null;
  const alreadyClosed = step.conversation.status === "closed";
  return result(step, "closed", alreadyClosed ? [] : ["close_politely"]);
}

function handOver(step, why) {
  step.state.proposal = null;
  return result(step, "needs_human", ["hand_over"], null, [{ type: "handed_to_ops", detail: why }]);
}

// A booked re-attempt or a return is final for the agent. An address or payment change can still be followed by a booking.
const isFinal = (done) => done.includes("reattempt") || done.includes("rto");
const isFinished = ({ state, facts }) => isFinal(state.done) || (state.done.length > 0 && !state.topic && !hasDetails(facts) && !facts.intent);

function afterFinished(step) {
  const { facts } = step;
  if (hasDetails(facts) || facts.no || (facts.intent && facts.intent !== "deliver")) return handOver(step, "Customer wants a change after the outcome was saved");
  return result(step, "resolved", [...step.notes, "already_done"]);
}

// Merge what the customer just said into what we already know.
function remember({ conversation, state, facts }) {
  const { line1, landmark, pincode: pin } = facts.address;
  if (facts.date) state.date = facts.date;
  if (facts.slot) state.slot = facts.slot;
  if (line1) {
    const { line1: full, joined } = joinHouseNumber(line1, conversation.address?.line1);
    state.address.line1 = full;
    state.address.joined = joined;
  }
  if (landmark !== null) state.address.landmark = landmark;
  if (pin) state.address.pincode = pin;

  state.topic = pickTopic(state, facts);
  if (state.topic === "rto") state.reason = facts.reason ?? state.reason;
  state.proposal = null;
}

function pickTopic(state, facts) {
  const { address, date, slot, intent } = facts;
  const wantsDay = date || slot;
  if (address.line1 || address.landmark || address.pincode || address.bad_pincode || intent === "address") return "address";
  if (state.topic === "address" && !state.done.includes("address_update") && (wantsDay || intent === "deliver" || !intent)) return "address";
  if (intent === "rto" && (facts.firm !== false || !wantsDay)) return "rto";
  if (intent === "prepaid") return "prepaid";
  if (wantsDay || intent === "deliver") return "deliver";
  if (intent === "unsure" || intent === "no_cash") return null;
  return state.topic;
}

function nextStep(step) {
  const { conversation, state, facts } = step;
  if (state.topic && !brandConfig(conversation.brand).actions.includes(ACTION_FOR[state.topic])) return handOver(step, "Brand does not allow this action");
  const isEmpty = !hasDetails(facts) && !["intent", "yes", "no", "info", "thanks", "discount"].some((key) => facts[key]);
  state.confused = isEmpty ? state.confused + 1 : 0;
  if (state.confused >= MAX_CONFUSED) return handOver(step, "Agent could not understand the customer");
  if (isEmpty) step.notes.push("steer_back");

  if (state.topic === "address") return nextAddressStep(step);
  if (state.topic === "deliver") return nextDeliveryStep(step);
  if (state.topic === "prepaid") return propose(step, "prepaid", {});
  if (state.topic === "rto") return propose(step, "rto", { reason: state.reason ?? "Customer refused" });

  if (facts.discount) return result(step, "active", ["no_promise", "deliver_or_return"]);
  if (facts.intent === "unsure" || (facts.no && !facts.intent)) return result(step, "active", ["deliver_or_return"]);
  return result(step, "active", [...step.notes, facts.intent === "no_cash" ? "ask_COD_NOT_READY" : `ask_${conversation.reason_code}`]);
}

function nextDeliveryStep(step) {
  const { state, now } = step;
  if (state.date) {
    const problem = checkDate(state.date, now);
    if (problem === "sunday") {
      step.notes.push("no_sunday"); // offer Monday, or Saturday when Monday is too far ahead
      const monday = addDays(state.date, 1);
      state.date = checkDate(monday, now) === "ok" ? monday : allowedDates(now).at(-1);
    } else if (problem !== "ok") {
      state.date = null;
      return result(step, "active", [...step.notes, problem, "ask_day"]);
    }
  }
  if (!state.date) return result(step, "active", [...step.notes, state.slot ? "ask_day_only" : "ask_day"]);

  const open = openSlots(state.date, now);
  if (state.slot === "any") state.slot = open[0];
  if (state.slot && !open.includes(state.slot)) {
    state.slot = null;
    step.notes.push("slot_over");
  }
  if (!state.slot) return result(step, "active", [...step.notes, "ask_slot"]);
  return propose(step, "reattempt", { date: state.date, slot: state.slot, note: "Confirmed by customer on chat" });
}

function nextAddressStep(step) {
  const { conversation, state, facts, pincode } = step;
  const known = state.address;
  if (facts.address.bad_pincode) {
    state.expect = "pincode";
    return result(step, "active", [...step.notes, "bad_pincode"]);
  }
  if (facts.address.pincode && pincode && !pincode.serviceable) {
    known.pincode = null;
    state.unserviceable = (state.unserviceable ?? 0) + 1;
    if (state.unserviceable >= 2) return handOver(step, "Pincode is not serviceable");
    state.expect = "pincode";
    return result(step, "active", [...step.notes, "pincode_not_served"]);
  }
  const missing = missingAddressPart(known, conversation.courier_remark ?? "");
  if (missing) {
    state.expect = missing === "address" ? null : missing;
    return result(step, "active", [...step.notes, `ask_${missing}`]);
  }
  const old = conversation.address ?? {};
  const pin = known.pincode ?? old.pincode;
  const city = cityFor(pin, old.city);
  const line1 = dropCity(known.line1 ?? old.line1, city);
  return propose(step, "address_update", { line1, landmark: known.landmark ?? "", city, pincode: pin });
}

// Use the address on file for parts that are not in doubt. The courier's remark says which part was wrong.
function missingAddressPart(known, remark) {
  if (!known.line1 && !known.landmark && !known.pincode) return "address";
  const isNewStreet = known.line1 && !known.joined;
  if (!known.line1 && /house number/i.test(remark)) return "line1";
  if (known.landmark === null && (known.line1 || /landmark/i.test(remark))) return "landmark";
  if (!known.pincode && (isNewStreet || /pincode/i.test(remark))) return "pincode";
  return null;
}

function propose(step, type, payload) {
  if (step.state.done.includes(type)) return handOver(step, "Customer wants a change after the outcome was saved");
  step.state.proposal = { type, payload };
  return result(step, "active", [...step.notes, `confirm_${type}`], null, [{ type: "outcome_proposed", detail: `Asked the customer to confirm: ${type}` }]);
}

function result(step, status, templates, action = null, events = []) {
  if (status !== "active") step.state.expect = null;
  return { state: step.state, status, templates, action, events };
}

// Called with what the TMS really said, so we never claim something is booked when it is not.
export function decideAfterWrite({ conversation, state: old, action, outcome, now }) {
  const state = structuredClone(old);
  const step = { conversation, state, facts: { address: {} }, pincode: null, now, notes: [] };
  if (action.type === "opt_out") return result(step, "opted_out", []);
  if (outcome === "pending") {
    const alreadyTold = state.told_pending;
    state.told_pending = true;
    return result(step, "active", alreadyTold ? [] : ["saving"]);
  }
  state.writing = null;
  state.told_pending = false;
  if (outcome === "rejected") return afterRejected(step, action);

  state.done.push(action.type);
  state.last_done = action;
  state.topic = null;
  step.notes.push(`done_${action.type}`);
  const canBook = !isFinal(state.done) && state.date; // they gave a day along with the address
  if (!canBook) return result(step, "resolved", step.notes);
  state.topic = "deliver";
  return nextDeliveryStep(step);
}

function afterRejected(step, action) {
  if (action.type !== "address_update" || step.state.unserviceable) return handOver(step, `TMS rejected the ${action.type}`);
  step.state.unserviceable = 1;
  Object.assign(step.state, { topic: "address", expect: "pincode" });
  step.state.address.pincode = null;
  return result(step, "active", ["pincode_not_served"]);
}
