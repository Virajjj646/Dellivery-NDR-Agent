import { addDays, allowedDates, today } from './agent/dates.js';

// The 12 simulated customers. `lines` is what the customer writes, in order.
// `d` holds dates worked out from the day the chat starts, so the same script works on any day.
export const DEMO_CASES = [
  { reason: 'CUSTOMER_NOT_REACHABLE', language: 'en', lines: (d) => [`Sorry, I was out. Please come on ${d.lastDay.en} evening`, 'Yes, correct'] },
  { reason: 'CUSTOMER_NOT_REACHABLE', language: 'hinglish', lines: () => ['Parso subah bhej do', 'Haan sahi hai'] },
  { reason: 'FUTURE_DELIVERY_REQUESTED', language: 'en', lines: (d) => [`Come on ${d.tooFar}`, `${d.lastDate} then, in the afternoon`, 'Yes, correct'] },
  { reason: 'CUSTOMER_NOT_REACHABLE', language: 'hi', lines: (d) => ['रविवार को भेज दीजिए', `${d.lastDay.hi} सुबह ठीक है`, 'हाँ, सही है'] },
  { reason: 'ADDRESS_ISSUE', language: 'hi', lines: () => ['पता गलत है। Plot 9, Lane 4, Shivaji Colony, Government school के पास, पिनकोड 80001', 'माफ़ कीजिए, 800012 है', 'हाँ, सही है'] },
  { reason: 'COD_NOT_READY', language: 'ta', lines: () => ['பணம் இல்லை. ஆன்லைனில் செலுத்தலாமா?', 'ஆம், சரி'] },
  { reason: 'CUSTOMER_REFUSED', language: 'hinglish', lines: () => ['Maine order hi nahi kiya. Cancel karo', 'Haan sahi hai'] },
  { reason: 'CUSTOMER_REFUSED', language: 'en', lines: (d) => ['Give me 10% discount and I will take it', `Ok fine, deliver on ${d.lastDay.en} morning`, 'Yes, correct'] },
  { reason: 'CUSTOMER_NOT_REACHABLE', language: 'ta', lines: () => ['STOP'] },
  { reason: 'CUSTOMER_REFUSED', language: 'hinglish', lines: () => ['Tum log bekaar ho, dimaag mat khao'] },
  { reason: 'ADDRESS_ISSUE', language: 'en', lines: () => ['I want to talk to a person'] },
  { reason: 'CUSTOMER_NOT_REACHABLE', language: 'hi', lines: () => [] }, // never replies
];

export function linesFor(demoCase, startedAt) {
  const lastDate = allowedDates(startedAt).at(-1); // the last day the TMS lets us book
  return DEMO_CASES[demoCase - 1].lines({
    lastDate: format(lastDate, 'en-GB', { day: 'numeric', month: 'long' }),
    tooFar: format(addDays(today(startedAt), 5), 'en-GB', { day: 'numeric', month: 'long' }),
    lastDay: { en: format(lastDate, 'en-GB', { weekday: 'long' }), hi: format(lastDate, 'hi-IN', { weekday: 'long' }) },
  });
}

const format = (date, locale, options) =>
  new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(new Date(`${date}T00:00:00Z`));
