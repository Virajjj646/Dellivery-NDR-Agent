// Reads house number, landmark and pincode with plain code, so an address never goes to an LLM.
import { normalise, toPlainDigits } from "./words.js";

const PIN_WORD = /(?:pin ?code|pin|पिनकोड|पिन कोड|पिन|பின்கோடு|பின்)\s*(?:is|no\.?|number|hai|है|:|-)*\s*/iu;
const LANDMARK_BEFORE = /(?:^|[\s,.])(?:landmark(?:\s+is)?|near(?:\s+to)?|opposite|opp\.?|behind|beside|next to|close to|लैंडमार्क|லேண்ட்மார்க்)\s*[:\-]?\s+([^,.\n।]+)/iu;
const LANDMARK_AFTER = /(?:^|[,.\n।])\s*([^,.\n।]+?)\s+(?:ke paas|ke pas|ke samne|ke saamne|ke peeche|के पास|के सामने|के पीछे|அருகில்|பக்கத்தில்|எதிரில்)/iu;
// Words that only appear when someone is describing a place.
const PLACE = /\b(?:flat|house|h\.? ?no|plot|door|room|floor|block|tower|apartments?|society|building|street|road|lane|gali|gully|nagar|colony|sector|cross|layout|marg|chowk|mohalla|vihar|enclave|phase|makaan|makan)\b|मकान|फ्लैट|घर नंबर|गली|नगर|कॉलोनी|सेक्टर|रोड|தெரு|நகர்|வீட்டு எண்|பிளாட்|சாலை|காலனி/iu;
const NO_LANDMARK = /^(?:no|none|not?hing|nahi|nahin|koi nahi|नहीं|कोई नहीं|இல்லை)(?:\s+\S+){0,2}$/iu;
const TIME = /\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|baje|bje|बजे|மணி|o'?clock|days?|din|दिन|நாட்கள்|நாள்|dec|jan|tarikh)/giu;
// Sentences around the address that are not part of it.
const FILLER = /address|missing|wrong|sorry|pata\b|galat|ghar ka number|number (?:missing|nahi)|पता|गलत|माफ|முகவரி|தவறு|மன்னிக்க/iu;
const LEAD_IN = /^(?:(?:no|yes|haan|nahi|नहीं|हां|हाँ|sorry)[,\s]+)?(?:it is|it's|its|this is|i live at|i am at|deliver (?:it )?to|(?:my |the |full |new |correct |right |sahi |naya |mera )*(?:address|pata)(?: is| hai)?|(?:मेरा |सही |नया |पूरा )*पता(?: है)?|(?:சரியான |புதிய |என் )*முகவரி)\s*[:\-]?\s*/iu;

export const looksLikePlace = (text) => PLACE.test(text) || LANDMARK_BEFORE.test(text) || LANDMARK_AFTER.test(text);

// expect = the one part we just asked for ("line1", "landmark" or "pincode"), so a bare "SBI ATM" is understood.
// rest = the message without the address, so "Shaam Nagar" is never read as "evening".
export function readAddress(text, expect) {
  let rest = toPlainDigits(text);
  const found = { line1: null, landmark: null, pincode: null, bad_pincode: null };

  const pin = findPincode(rest, expect);
  if (pin) {
    found[/^[1-9]\d{5}$/.test(pin.digits) ? "pincode" : "bad_pincode"] = pin.digits;
    rest = rest.replace(pin.matched, "\n"); // the pincode ends the address
  }
  const landmark = rest.match(LANDMARK_BEFORE) ?? rest.match(LANDMARK_AFTER);
  if (landmark) {
    found.landmark = landmark[1].trim();
    rest = rest.replace(landmark[0], " , ");
  }
  // "Come to my house at 5 pm" has a place word and a number, but the number is a time.
  const withoutTimes = rest.replace(TIME, " ");
  const isAddress = (PLACE.test(rest) && /\d/.test(withoutTimes)) || (pin && landmark) || expect === "line1";
  if (isAddress) {
    const line1 = findLine1(rest);
    if (line1) {
      found.line1 = line1.address;
      rest = line1.rest;
    }
  } else if (expect === "landmark" && !landmark && !pin) {
    const answer = rest.replace(/[.,!।]+$/, "").trim();
    found.landmark = NO_LANDMARK.test(answer) ? "" : answer; // "" = they have none, null = not asked yet
  }
  return { ...found, rest };
}

function findPincode(text, expect) {
  const full = text.match(/(?<!\d)[1-9]\d{2}\s?\d{3}(?!\d)/); // 400021 or 400 021
  const labelled = text.match(new RegExp(PIN_WORD.source + "(\\d[\\d ]{0,8}\\d)", "iu"));
  const atEnd = text.match(/(?<!\d)(\d{4,7})\s*[.।]?\s*$/); // "..., landmark SBI ATM, 40002"
  const onlyNumber = expect === "pincode" ? text.match(/(?<!\d)(\d{2,8})(?!\d)/) : null;
  if (labelled) return { digits: labelled[1].replace(/\s/g, ""), matched: labelled[0] };
  if (full) return { digits: full[0].replace(/\s/g, ""), matched: full[0] };
  const short = atEnd ?? onlyNumber;
  return short ? { digits: short[1], matched: short[0] } : null;
}

// Keep the comma parts from the first one with a number or a place word, inside the sentence that has it.
function findLine1(text) {
  const sentences = text.split(/[:\n।]|(?<=[\p{L}\p{M}]{3})\.\s/u);
  const isPart = (part) => /\d/.test(part) || PLACE.test(part);
  const index = sentences.findIndex((s) => s.split(",").some((part) => isPart(part.replace(LEAD_IN, "")) && !FILLER.test(part.replace(LEAD_IN, "").trim())));
  if (index < 0) return null;
  const parts = sentences[index].replace(LEAD_IN, "").trim().replace(LEAD_IN, "").split(",").map((p) => p.replace(/[\s.-]+$/, "").trim()).filter(Boolean);
  const start = parts.findIndex((part) => isPart(part) && !FILLER.test(part));
  const address = parts.slice(start).filter((p) => !FILLER.test(p)).join(", ");
  const others = [...sentences.slice(0, index), parts.slice(0, start).join(", "), ...sentences.slice(index + 1)];
  return { address, rest: others.filter((s) => s.trim()).join(". ") };
}

// "House 14" alone is only a house number, so we put it in front of the street we already have.
export function joinHouseNumber(line1, oldLine1) {
  const onlyHouse = /^(?:(?:house|flat|plot|door|h\.?)?\s*(?:no\.?|number)?\s*(?:is|[:\-])?\s*[a-z]?-?\d+[a-z]?(?:\/\d+)?)$/i.test(line1);
  return onlyHouse && oldLine1 ? { line1: `${line1}, ${oldLine1}`, joined: true } : { line1, joined: false };
}

// The TMS does not tell us the city, but the first 3 digits of a pincode do. These are the 10 pilot cities.
const CITY_BY_PIN = {
  110: "Delhi", 226: "Lucknow", 302: "Jaipur", 400: "Mumbai", 411: "Pune",
  500: "Hyderabad", 560: "Bengaluru", 600: "Chennai", 641: "Coimbatore", 800: "Patna",
};
export const cityFor = (pincode, oldCity) => CITY_BY_PIN[pincode.slice(0, 3)] ?? oldCity;

// "Sector 21, Mumbai" with city Mumbai -> "Sector 21". The city goes in its own TMS field.
export function dropCity(line1, city) {
  if (!city) return line1;
  const parts = line1.split(",").map((p) => p.trim());
  const kept = parts.filter((p) => normalise(p) !== normalise(city));
  return kept.join(", ") || line1;
}
