// Everything about days and slots. All dates are IST calendar dates written as "YYYY-MM-DD".
import { normalise, pattern } from "./words.js";

const MAX_DAYS_AHEAD = 3;
const SLOTS = ["morning", "afternoon", "evening"];
const SLOT_ENDS_AT = { morning: 12, afternoon: 16, evening: 21 }; // hour in IST
const TOO_FAR = 99;

const inIndia = (now, options) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", ...options }).format(now);
export const today = (now) => inIndia(now, { year: "numeric", month: "2-digit", day: "2-digit" });
const hourNow = (now) => Number(inIndia(now, { hour: "2-digit", hourCycle: "h23" }));

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export const weekday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
const daysBetween = (from, to) => Math.round((new Date(to) - new Date(from)) / 86400000);

// The TMS rule: today to 3 days ahead, never a Sunday. Returns "ok" or the name of the problem.
export function checkDate(date, now) {
  const ahead = daysBetween(today(now), date);
  if (ahead < 0 || ahead > MAX_DAYS_AHEAD) return "too_far";
  if (weekday(date) === 0) return "sunday";
  return openSlots(date, now).length ? "ok" : "slot_over";
}

// Slots that have not ended yet. Only today can have fewer than three.
export function openSlots(date, now) {
  if (date !== today(now)) return SLOTS;
  return SLOTS.filter((slot) => hourNow(now) < SLOT_ENDS_AT[slot]);
}

export function allowedDates(now) {
  return [0, 1, 2, 3].map((n) => addDays(today(now), n)).filter((date) => checkDate(date, now) === "ok");
}

// ---- Reading a day and a slot out of a message ----

const DAY_WORDS = {
  0: "today | tonight | aaj | aj | आज | இன்று | இன்றைக்கு | இன்னைக்கு | innaiku | inniku",
  1: "tomorrow | tommorow | tomorow | tmrw | tmr | kal | कल | நாளை | naalai | naalaikku | nalaiku",
  2: "day after tomorrow | day after | parso | parson | parsoon | परसों | நாளை மறுநாள் | நாளைக்கு மறுநாள் | நாளை மறுநாளை | மறுநாள் | நாளன்னைக்கு | naalai marunaal",
  3: "tarso | narso | तरसों | नरसों",
  [TOO_FAR]: "next week | next month | after a week | agle hafte | agle mahine | अगले हफ्ते | अगले सप्ताह | अगले महीने | அடுத்த வாரம் | அடுத்த மாதம்",
  any: "asap | as soon as possible | any day | anytime | any time | kabhi bhi | kisi bhi din | किसी भी दिन | jaldi se jaldi | कभी भी | जल्दी से जल्दी | எப்போது வேண்டுமானாலும் | சீக்கிரம்",
};
const WEEKDAY_WORDS = [
  "sunday | ravivar | raviwar | itvaar | itwar | रविवार | इतवार | ஞாயிறு | ஞாயிற்று",
  "monday | mon | somvar | somwar | somvaar | सोमवार | திங்கள் | திங்கட்",
  "tuesday | tue | mangalvar | mangalwar | मंगलवार | செவ்வாய்",
  "wednesday | wed | budhvar | budhwar | बुधवार | புதன்",
  "thursday | thu | thurs | guruvar | guruwar | गुरुवार | வியாழன் | வியாழ",
  "friday | fri | shukravar | shukrawar | शुक्रवार | வெள்ளி",
  "saturday | sat | shanivar | shaniwar | शनिवार | சனி",
];
const SLOT_WORDS = {
  morning: "morning | first half | subah | subha | savere | सुबह | सवेरे | காலை | kaalai",
  afternoon: "afternoon | noon | second half | after lunch | lunch time | dopahar | dopehar | dopahr | dupahar | दोपहर | மதியம் | மதிய | பிற்பகல் | madhiyam",
  evening: "evening | eve | shaam | sham | night | tonight | raat | शाम | रात | மாலை | சாயங்கால | இரவு | maalai",
  any: "anytime | any time | any slot | kisi bhi time | kisi bhi samay | किसी भी समय | किसी भी टाइम | whole day | all day | kabhi bhi | pura din | पूरा दिन | कभी भी | எப்போது வேண்டுமானாலும்",
};
const toPairs = (words) => Object.entries(words).flatMap(([value, text]) => text.split(" | ").map((p) => ({ value, phrase: pattern(p) })));
const byLength = (a, b) => b.phrase.length - a.phrase.length; // so "day after tomorrow" is found before "tomorrow"
const DAYS = [...toPairs(DAY_WORDS), ...toPairs(WEEKDAY_WORDS).map((w) => ({ ...w, value: `weekday${w.value}` }))].sort(byLength);
const SLOT_PAIRS = toPairs(SLOT_WORDS).sort(byLength);

// All matches in the order the customer wrote them.
function findAll(text, pairs) {
  const found = [];
  for (const { value, phrase } of pairs) {
    const at = text.indexOf(phrase);
    if (at < 0) continue;
    found.push({ value, at });
    text = text.replace(phrase, " ".repeat(phrase.length)); // blank it out so a shorter phrase cannot match inside it
  }
  return found;
}

const NOT_BEFORE = /\s(?=(?:not|can'?t|cannot|won'?t|don'?t|do not)\s)/gi; // English: "not tomorrow"
const NOT_AFTER = /(\s(?:nahi|nahin|nhi|mat|tha|thi|नहीं|नही|मत|था|थी|थे|வேண்டாம்|முடியாது|மாட்டேன்|இல்லை))(?=[\s,.!?।]|$)/gi; // Hindi, Tamil: "kal nahi"
const NEGATIVE = /(?:^|\s)(?:not|can'?t|cannot|won'?t|don'?t|do not|nahi|nahin|nhi|mat|tha|thi|नहीं|नही|मत|था|थी|थे|வேண்டாம்|முடியாது|மாட்டேன்|இல்லை)(?=\s|$)/i;

// "Kal nahi, parso shaam" -> parso, evening. A day in a negative part is what the customer does NOT want.
// asked is what we just asked for ("day" or "slot"), so a bare "29" or "5" can be understood.
export function readDayAndSlot(text, now, asked = null) {
  const isShort = normalise(text).trim().split(" ").length <= MAX_WORDS_WITH_BARE_NUMBER;
  const question = isShort ? asked : null;
  const parts = text
    .replace(/’/g, "'")
    .replace(NOT_BEFORE, "|")
    .replace(NOT_AFTER, "$1|")
    .split(/[|,;!?।\n]|\.(?!\d)|\sbut\s|\slekin\s|\sलेकिन\s|\sinstead of\s/i);
  let day = null;
  let slot = null;
  let refusedDay = null; // "kal subah nahi, shaam ko" refuses the morning, not the day
  for (const part of parts) {
    const words = normalise(part);
    const days = [...findAll(words, DAYS), ...findNumericDay(part, now, question)].sort((a, b) => a.at - b.at);
    const named = findAll(words, SLOT_PAIRS).sort((a, b) => a.at - b.at);
    const slots = named.length ? named : findHour(part, question); // "raat 8 baje": the word wins over the hour
    if (NEGATIVE.test(part)) {
      const refused = days.shift();
      if (slots.shift()) refusedDay = refused?.value ?? null;
    }
    day = days.at(-1)?.value ?? day;
    slot = slots.at(-1)?.value ?? slot;
  }
  if (day === null && slot !== null) day = refusedDay;
  return { date: day === null ? null : toDate(day, now), slot };
}

// Turn "1", "weekday3" or "any" into a real date. "any" becomes the first day we can deliver.
function toDate(day, now) {
  if (day === "any") return allowedDates(now)[0];
  const start = today(now);
  if (String(day).startsWith("weekday")) return addDays(start, (Number(day.slice(7)) - weekday(start) + 7) % 7);
  return addDays(start, Number(day));
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, ek: 1, do: 2, teen: 3, एक: 1, दो: 2, तीन: 3, ஒரு: 1, இரண்டு: 2, மூன்று: 3 };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// "29th", "29 ko", "29 को", "29ஆம்", "29 tarikh". Not "2nd floor", "4th Cross" or "3rd time".
const DAY_ENDING = "(?:st|nd|rd|th)(?!\\s+(?:[a-z]+\\s+)?(?:floor|cross|main|street|road|lane|block|stage|phase|sector|time|attempt|try|order|parcel|call|message)\\b)(?![a-z])"
  + "|\\s*-?\\s*(?:(?:ko|tak|tarikh|tareekh|tarik|taarikh|date)\\b|को|तक|तारीख|தேதி|ஆம்|ம் தேதி|வது|அன்று|க்கு)";
const MARKED_DAY = new RegExp(`(?<![\\d:./-])(\\d{1,2})(?:${DAY_ENDING})`, "g");

// A bare "29" counts only in a short reply to our question, and never with a unit after it: "30 rupees", "5 baje".
const MAX_WORDS_WITH_BARE_NUMBER = 5;
const BARE_NUMBER = /(?<![\d:.-])(\d{1,2})(?![\d:.-]|\s*(?:am|pm|baje|bje|बजे|மணி|o'?clock|rs|rupees?|rupaye|रुपये|₹|%|percent|parcels?|items?|orders?|pieces?|min|mins|minutes?|hours?|hrs?|ghante|days?|din|दिन|நாள்|நாட்கள்|times?|baar))/gi;

// "after 2 days", "2 din baad", "28 Dec", "28/12", "29th", or a bare "29"
function findNumericDay(part, now, asked) {
  const text = part.toLowerCase();
  const later = text.match(/(?:in|after)\s+(\d+|one|two|three)\s+days?|(\d+|ek|do|teen|एक|दो|तीन|ஒரு|இரண்டு|மூன்று)\s*(?:days? later|din baad|din ke baad|दिन बाद|दिन के बाद|நாட்கள் கழித்து|நாள் கழித்து)/);
  if (later) {
    const n = later[1] ?? later[2];
    return [{ value: Math.min(NUMBER_WORDS[n] ?? Number(n), TOO_FAR), at: later.index }];
  }
  const month = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
  const dayFirst = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${month}\\b`));
  const monthFirst = text.match(new RegExp(`\\b${month}\\s+(\\d{1,2})\\b`));
  const slash = text.match(/\b(\d{1,2})[/-](1[0-2]|0?[1-9])\b(?!\s*(?:am|pm|baje|बजे))/);
  const marked = [...text.matchAll(MARKED_DAY)].filter((match) => isDayNumber(match[1]));
  if (dayFirst) return [{ value: offsetOf(dayFirst[1], MONTHS.indexOf(dayFirst[2]) + 1, now), at: dayFirst.index }];
  if (monthFirst) return [{ value: offsetOf(monthFirst[2], MONTHS.indexOf(monthFirst[1]) + 1, now), at: monthFirst.index }];
  const isTimeRange = asked === "slot" && slash && slash[1] <= 12; // asked for a time, "10-12" is not 10 December
  if (slash && !isTimeRange) return [{ value: offsetOf(slash[1], Number(slash[2]), now), at: slash.index }];
  if (marked.length) return marked.map((match) => ({ value: offsetOf(match[1], null, now), at: match.index }));
  if (!asked) return [];
  return [...text.matchAll(BARE_NUMBER)]
    .filter((match) => isDayNumber(match[1]) && (asked === "day" || match[1] > 12)) // asked for a time, "5" means 5 pm
    .map((match) => ({ value: offsetOf(match[1], null, now), at: match.index }));
}
const isDayNumber = (day) => Number(day) >= 1 && Number(day) <= 31;

// How many days until that date. Anything we cannot offer comes back as TOO_FAR.
function offsetOf(day, month, now) {
  for (let n = 0; n <= MAX_DAYS_AHEAD; n++) {
    const [, m, d] = addDays(today(now), n).split("-").map(Number);
    if (d === Number(day) && (month === null || m === month)) return n;
  }
  return TOO_FAR;
}

// "5 pm", "shaam 6 baje", "after 10 o'clock". Without am or pm we assume delivery hours, so 5 means 5 pm.
function findHour(part, asked) {
  const text = part.toLowerCase();
  const bare = asked === "slot" && /^\D*(?:[1-9]|1[0-2])(?:\s*(?:-|to|se)\s*\d{1,2})?\D*$/.test(text) ? text.match(/(\d{1,2})/) : null; // "5" or "5-7"
  const match = text.match(/(\d{1,2})(?:[:.]\d{2})?\s*(?:(?:-|to|and|se)\s*\d{1,2}(?:[:.]\d{2})?\s*)?(am|pm|baje|bje|बजे|மணி|o'?clock)/)
    ?? text.match(/(?:after|before|by|around)\s+(\d{1,2})(?!\d|\s*(?:days?|weeks?|din|[a-z]{3}\b))/)
    ?? bare;
  if (!match) return [];
  let hour = Number(match[1]);
  if (hour > 23) return [];
  if (hour < 12 && (match[2] === "pm" || (match[2] !== "am" && hour < 8))) hour += 12;
  const value = hour < 12 ? "morning" : hour < 16 ? "afternoon" : "evening";
  return [{ value, at: match.index }];
}
