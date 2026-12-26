// Hides personal details before any text leaves our server for an LLM.
import { toPlainDigits } from "./words.js";
import { looksLikePlace } from "./address.js";

export function maskText(text, conversation) {
  let masked = toPlainDigits(text)
    .replace(/\S+@\S+/g, "[ID]") // email or UPI id
    .replace(/(my name is|mera naam|मेरा नाम|என் பெயர்)\s+[\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?/giu, "$1 [NAME]")
    .replace(/\d[\d\s-]{2,}\d|\d{3,}/g, "[NUMBER]"); // phones, pincodes, order numbers
  for (const name of (conversation.customer_name ?? "").split(/\s+/)) {
    if (name.length > 2) masked = masked.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu"), "[NAME]");
  }
  return masked;
}

// An address cannot be masked reliably, so a message that looks like one is never sent at all.
export const isSafeForLlm = (text) => !looksLikePlace(text);
