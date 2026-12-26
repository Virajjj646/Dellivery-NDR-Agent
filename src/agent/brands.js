// What each brand allows. A brand that is not listed gets the default.
const DEFAULT = {
  tone: "friendly",
  actions: ["reattempt", "address_update", "prepaid", "rto"],
  languages: ["en", "hinglish", "hi", "ta"],
};
const BRANDS = {
  Wakefit: { tone: "formal" },
  "Lenskart Lite": { tone: "formal" },
};
export const brandConfig = (brand) => ({ ...DEFAULT, ...BRANDS[brand] });
