// Every sentence the agent can say. It cannot promise a refund, because no such sentence exists.
import { brandConfig } from "./brands.js";
import { allowedDates } from "./dates.js";

const TEXT = {
  greeting_friendly: { en: "Hi {name}! 👋", hinglish: "Hi {name}! 👋", hi: "नमस्ते {name}! 👋", ta: "வணக்கம் {name}! 👋" },
  greeting_formal: { en: "Hello {name}.", hinglish: "Namaste {name}.", hi: "नमस्ते {name}।", ta: "வணக்கம் {name}." },
  intro: {
    en: "This is Dellivery's automated assistant, about your {brand} order (cash on delivery ₹{amount}).",
    hinglish: "Main Dellivery ka automated assistant hoon, aapke {brand} order ke baare mein (cash on delivery ₹{amount}).",
    hi: "मैं Dellivery का ऑटोमेटेड असिस्टेंट हूँ, आपके {brand} ऑर्डर के बारे में (कैश ऑन डिलीवरी ₹{amount})।",
    ta: "நான் Dellivery-யின் தானியங்கி உதவியாளர், உங்கள் {brand} ஆர்டர் பற்றி (கேஷ் ஆன் டெலிவரி ₹{amount}).",
  },
  stop_hint: {
    en: "Reply STOP to get no more messages.",
    hinglish: "Messages band karne ke liye STOP likhein.",
    hi: "मैसेज बंद करने के लिए STOP लिखें।",
    ta: "செய்திகளை நிறுத்த STOP என அனுப்பவும்.",
  },
  reminder: {
    en: "Just one reminder: your {brand} parcel is still waiting.",
    hinglish: "Bas ek reminder: aapka {brand} parcel abhi bhi ruka hua hai.",
    hi: "बस एक रिमाइंडर: आपका {brand} पार्सल अभी भी रुका हुआ है।",
    ta: "ஒரு நினைவூட்டல்: உங்கள் {brand} பார்சல் இன்னும் காத்திருக்கிறது.",
  },

  // First question for each failure reason
  ask_CUSTOMER_NOT_REACHABLE: {
    en: "Our courier could not reach you. Which day should we deliver, and morning, afternoon or evening?",
    hinglish: "Courier aap tak nahi pahunch paaya. Kis din deliver karein, aur subah, dopahar ya shaam?",
    hi: "कूरियर आप तक नहीं पहुँच पाया। किस दिन डिलीवर करें, और सुबह, दोपहर या शाम?",
    ta: "கூரியரால் உங்களை தொடர்பு கொள்ள முடியவில்லை. எந்த நாள் டெலிவரி செய்யலாம்? காலை, மதியம் அல்லது மாலை?",
  },
  ask_FUTURE_DELIVERY_REQUESTED: {
    en: "You asked us to come later. Which day suits you, and morning, afternoon or evening?",
    hinglish: "Aapne baad mein aane ko kaha tha. Kaun sa din theek rahega, aur subah, dopahar ya shaam?",
    hi: "आपने बाद में आने को कहा था। कौन सा दिन ठीक रहेगा, और सुबह, दोपहर या शाम?",
    ta: "பிறகு வரச் சொன்னீர்கள். எந்த நாள் வசதி? காலை, மதியம் அல்லது மாலை?",
  },
  ask_ADDRESS_ISSUE: {
    en: "Our courier could not find your address. Please send the full address: house number and street, a nearby landmark, and the 6-digit pincode.",
    hinglish: "Courier ko aapka address nahi mila. Poora address bhejein: ghar ka number aur gali, paas ka landmark, aur 6 digit ka pincode.",
    hi: "कूरियर को आपका पता नहीं मिला। पूरा पता भेजें: मकान नंबर और गली, पास का लैंडमार्क, और 6 अंकों का पिनकोड।",
    ta: "கூரியரால் உங்கள் முகவரியை கண்டுபிடிக்க முடியவில்லை. முழு முகவரியை அனுப்பவும்: வீட்டு எண் மற்றும் தெரு, அருகிலுள்ள அடையாளம், 6 இலக்க பின்கோடு.",
  },
  ask_CUSTOMER_REFUSED: {
    en: "We were told you did not take the parcel. Would you like us to deliver it again, or return it to the seller?",
    hinglish: "Humein bataya gaya ki aapne parcel nahi liya. Dobara deliver karein, ya seller ko wapas bhej dein?",
    hi: "हमें बताया गया कि आपने पार्सल नहीं लिया। दोबारा डिलीवर करें, या सेलर को वापस भेज दें?",
    ta: "நீங்கள் பார்சலை பெறவில்லை என்று தெரிந்தது. மீண்டும் டெலிவரி செய்யவா, அல்லது விற்பனையாளருக்கு திருப்பி அனுப்பவா?",
  },
  ask_COD_NOT_READY: {
    en: "The cash was not ready at delivery. Would you like to pay online instead, or choose a day to pay cash at the door?",
    hinglish: "Delivery ke time cash ready nahi tha. Online pay karna chahenge, ya cash ke liye koi aur din chunenge?",
    hi: "डिलीवरी के समय कैश तैयार नहीं था। क्या आप ऑनलाइन भुगतान करेंगे, या कैश के लिए कोई और दिन चुनेंगे?",
    ta: "டெலிவரி நேரத்தில் பணம் தயாராக இல்லை. ஆன்லைனில் செலுத்துகிறீர்களா, அல்லது பணம் கொடுக்க வேறு நாள் தேர்வு செய்கிறீர்களா?",
  },

  // Asking for what is missing
  ask_day: {
    en: "Which day should we deliver? We can come on {days}. Morning, afternoon or evening?",
    hinglish: "Kis din deliver karein? Hum {days} ko aa sakte hain. Subah, dopahar ya shaam?",
    hi: "किस दिन डिलीवर करें? हम {days} को आ सकते हैं। सुबह, दोपहर या शाम?",
    ta: "எந்த நாள் டெலிவரி செய்யலாம்? {days} வர முடியும். காலை, மதியம் அல்லது மாலை?",
  },
  ask_day_only: {
    en: "Which day should we come? We can deliver on {days}.",
    hinglish: "Kis din aayein? Hum {days} ko aa sakte hain.",
    hi: "किस दिन आएँ? हम {days} को आ सकते हैं।",
    ta: "எந்த நாள் வரலாம்? {days} டெலிவரி செய்ய முடியும்.",
  },
  ask_slot: {
    en: "What time suits you on {date}: morning, afternoon or evening?",
    hinglish: "{date} ko kaun sa time theek rahega: subah, dopahar ya shaam?",
    hi: "{date} को कौन सा समय ठीक रहेगा: सुबह, दोपहर या शाम?",
    ta: "{date} எந்த நேரம் வசதி: காலை, மதியம் அல்லது மாலை?",
  },
  no_sunday: {
    en: "We do not deliver on Sundays.",
    hinglish: "Sunday ko delivery nahi hoti.",
    hi: "रविवार को डिलीवरी नहीं होती।",
    ta: "ஞாயிற்றுக்கிழமை டெலிவரி இல்லை.",
  },
  too_far: {
    en: "We can only book up to 3 days ahead.",
    hinglish: "Hum sirf agle 3 din tak ki booking kar sakte hain.",
    hi: "हम सिर्फ़ अगले 3 दिन तक की बुकिंग कर सकते हैं।",
    ta: "அடுத்த 3 நாட்களுக்குள் மட்டுமே பதிவு செய்ய முடியும்.",
  },
  slot_over: {
    en: "That time has already passed.",
    hinglish: "Woh time nikal chuka hai.",
    hi: "वह समय निकल चुका है।",
    ta: "அந்த நேரம் கடந்துவிட்டது.",
  },
  ask_address: {
    en: "Please send the full address: house number and street, a nearby landmark, and the 6-digit pincode.",
    hinglish: "Poora address bhejein: ghar ka number aur gali, paas ka landmark, aur 6 digit ka pincode.",
    hi: "पूरा पता भेजें: मकान नंबर और गली, पास का लैंडमार्क, और 6 अंकों का पिनकोड।",
    ta: "முழு முகவரியை அனுப்பவும்: வீட்டு எண் மற்றும் தெரு, அருகிலுள்ள அடையாளம், 6 இலக்க பின்கோடு.",
  },
  ask_line1: {
    en: "Please send the house or flat number and the street.",
    hinglish: "Ghar ya flat ka number aur gali bhejein.",
    hi: "मकान या फ्लैट नंबर और गली भेजें।",
    ta: "வீடு அல்லது பிளாட் எண் மற்றும் தெருவை அனுப்பவும்.",
  },
  ask_landmark: {
    en: "What is a landmark near your home, such as a shop, temple or school?",
    hinglish: "Ghar ke paas koi landmark batayein, jaise dukaan, mandir ya school?",
    hi: "घर के पास कोई लैंडमार्क बताएँ, जैसे दुकान, मंदिर या स्कूल?",
    ta: "வீட்டின் அருகிலுள்ள அடையாளம் என்ன? கடை, கோவில் அல்லது பள்ளி போன்றவை.",
  },
  ask_pincode: {
    en: "What is the 6-digit pincode?",
    hinglish: "6 digit ka pincode kya hai?",
    hi: "6 अंकों का पिनकोड क्या है?",
    ta: "6 இலக்க பின்கோடு என்ன?",
  },
  bad_pincode: {
    en: "That pincode does not look right. A pincode has 6 digits. Could you send it again?",
    hinglish: "Yeh pincode sahi nahi lag raha. Pincode 6 digit ka hota hai. Dobara bhejenge?",
    hi: "यह पिनकोड सही नहीं लग रहा। पिनकोड 6 अंकों का होता है। क्या आप दोबारा भेजेंगे?",
    ta: "இந்த பின்கோடு சரியாக இல்லை. பின்கோடு 6 இலக்கங்கள் கொண்டது. மீண்டும் அனுப்ப முடியுமா?",
  },
  pincode_not_served: {
    en: "We do not deliver to that pincode. Could you check it and send the correct one?",
    hinglish: "Us pincode par hamari delivery nahi hai. Check karke sahi pincode bhejenge?",
    hi: "उस पिनकोड पर हमारी डिलीवरी नहीं है। जाँचकर सही पिनकोड भेजेंगे?",
    ta: "அந்த பின்கோடுக்கு டெலிவரி இல்லை. சரிபார்த்து சரியான பின்கோடை அனுப்ப முடியுமா?",
  },
  ask_correction: {
    en: "What should I correct? You can send just the part that is wrong.",
    hinglish: "Kya theek karna hai? Sirf galat hissa bhi bhej sakte hain.",
    hi: "क्या ठीक करना है? आप सिर्फ़ गलत हिस्सा भी भेज सकते हैं।",
    ta: "எதை திருத்த வேண்டும்? தவறான பகுதியை மட்டும் அனுப்பலாம்.",
  },
  deliver_or_return: {
    en: "Should we deliver it again, or return it to the seller? If a family member ordered it, tell me which day suits you.",
    hinglish: "Dobara deliver karein, ya seller ko wapas bhej dein? Agar ghar mein kisi ne order kiya hai, toh din bata dijiye.",
    hi: "दोबारा डिलीवर करें, या सेलर को वापस भेज दें? अगर घर में किसी ने ऑर्डर किया है, तो दिन बता दीजिए।",
    ta: "மீண்டும் டெலிவரி செய்யவா, அல்லது விற்பனையாளருக்கு திருப்பி அனுப்பவா? வீட்டில் யாராவது ஆர்டர் செய்திருந்தால், வசதியான நாளை சொல்லுங்கள்.",
  },

  // Confirming before we write anything
  confirm_reattempt: {
    en: "Delivery on {date}, {slot}. Is that correct?",
    hinglish: "Delivery {date} ko, {slot}. Sahi hai?",
    hi: "डिलीवरी {date} को, {slot}। क्या यह सही है?",
    ta: "டெலிவரி {date}, {slot}. சரியா?",
  },
  confirm_address_update: {
    en: "New address: {address}. Is that correct?",
    hinglish: "Naya address: {address}. Sahi hai?",
    hi: "नया पता: {address}। क्या यह सही है?",
    ta: "புதிய முகவரி: {address}. சரியா?",
  },
  confirm_prepaid: {
    en: "I can switch this order to online payment of ₹{amount}, and you will get a payment link. Shall I do that?",
    hinglish: "Main is order ko ₹{amount} ke online payment mein badal sakta hoon, aapko payment link milega. Kar doon?",
    hi: "मैं इस ऑर्डर को ₹{amount} के ऑनलाइन भुगतान में बदल सकता हूँ, आपको पेमेंट लिंक मिलेगा। कर दूँ?",
    ta: "இந்த ஆர்டரை ₹{amount} ஆன்லைன் கட்டணமாக மாற்றலாம், உங்களுக்கு பேமெண்ட் லிங்க் வரும். மாற்றவா?",
  },
  confirm_rto: {
    en: "I will cancel the delivery and return the parcel to the seller. Is that correct?",
    hinglish: "Main delivery cancel karke parcel seller ko wapas bhej dunga. Sahi hai?",
    hi: "मैं डिलीवरी रद्द करके पार्सल सेलर को वापस भेज दूँगा। क्या यह सही है?",
    ta: "டெலிவரியை ரத்து செய்து பார்சலை விற்பனையாளருக்கு திருப்பி அனுப்புகிறேன். சரியா?",
  },

  // After the TMS answered
  done_reattempt: {
    en: "Booked. Your parcel will come on {done_date}, {done_slot}.",
    hinglish: "Book ho gaya. Aapka parcel {done_date} ko aayega, {done_slot}.",
    hi: "बुक हो गया। आपका पार्सल {done_date} को आएगा, {done_slot}।",
    ta: "பதிவு செய்யப்பட்டது. உங்கள் பார்சல் {done_date} வரும், {done_slot}.",
  },
  done_address_update: {
    en: "Your address is updated. The courier will use it on the next attempt.",
    hinglish: "Aapka address update ho gaya. Courier agli baar isi address par aayega.",
    hi: "आपका पता अपडेट हो गया। कूरियर अगली बार इसी पते पर आएगा।",
    ta: "உங்கள் முகவரி புதுப்பிக்கப்பட்டது. கூரியர் அடுத்த முறை இந்த முகவரிக்கு வருவார்.",
  },
  done_prepaid: {
    en: "Done. Your order is now prepaid, and the payment link will be sent to you.",
    hinglish: "Ho gaya. Aapka order ab prepaid hai, payment link aapko bheja jayega.",
    hi: "हो गया। आपका ऑर्डर अब प्रीपेड है, पेमेंट लिंक आपको भेजा जाएगा।",
    ta: "முடிந்தது. உங்கள் ஆர்டர் இப்போது ப்ரீபெய்ட், பேமெண்ட் லிங்க் உங்களுக்கு அனுப்பப்படும்.",
  },
  done_rto: {
    en: "Done. The parcel will go back to the seller, and you do not need to do anything.",
    hinglish: "Ho gaya. Parcel seller ko wapas jayega, aapko kuch karne ki zaroorat nahi.",
    hi: "हो गया। पार्सल सेलर को वापस जाएगा, आपको कुछ करने की ज़रूरत नहीं।",
    ta: "முடிந்தது. பார்சல் விற்பனையாளருக்கு திரும்பும், நீங்கள் எதுவும் செய்ய வேண்டியதில்லை.",
  },
  saving: {
    en: "Got it. Our system is slow right now, so I will message you once this is saved.",
    hinglish: "Samajh gaya. System abhi slow hai, save hote hi message karunga.",
    hi: "समझ गया। सिस्टम अभी धीमा है, सेव होते ही मैसेज करूँगा।",
    ta: "புரிந்தது. சிஸ்டம் இப்போது மெதுவாக உள்ளது, சேமித்ததும் செய்தி அனுப்புகிறேன்.",
  },
  still_saving: {
    en: "I am still saving your last answer. I will message you once it is done.",
    hinglish: "Aapka pichla jawab abhi save ho raha hai. Hote hi message karunga.",
    hi: "आपका पिछला जवाब अभी सेव हो रहा है। होते ही मैसेज करूँगा।",
    ta: "உங்கள் முந்தைய பதில் இன்னும் சேமிக்கப்படுகிறது. முடிந்ததும் செய்தி அனுப்புகிறேன்.",
  },
  already_done: {
    en: "This is already saved. Tell me if you need anything changed.",
    hinglish: "Yeh pehle se save hai. Kuch badalna ho toh bataiye.",
    hi: "यह पहले से सेव है। कुछ बदलना हो तो बताइए।",
    ta: "இது ஏற்கனவே சேமிக்கப்பட்டது. ஏதாவது மாற்ற வேண்டுமென்றால் சொல்லுங்கள்.",
  },

  // Safety and closing
  no_promise: {
    en: "I cannot offer money off or money back on this order.",
    hinglish: "Is order par main paise kam ya wapas karne ka vaada nahi kar sakta.",
    hi: "इस ऑर्डर पर मैं पैसे कम या वापस करने का वादा नहीं कर सकता।",
    ta: "இந்த ஆர்டரில் விலை குறைப்போ பணம் திரும்ப தருவதோ என்னால் உறுதி அளிக்க முடியாது.",
  },
  info: {
    en: "I am Dellivery's automated assistant. This is your {brand} order, amount ₹{amount}.",
    hinglish: "Main Dellivery ka automated assistant hoon. Yeh aapka {brand} order hai, amount ₹{amount}.",
    hi: "मैं Dellivery का ऑटोमेटेड असिस्टेंट हूँ। यह आपका {brand} ऑर्डर है, राशि ₹{amount}।",
    ta: "நான் Dellivery-யின் தானியங்கி உதவியாளர். இது உங்கள் {brand} ஆர்டர், தொகை ₹{amount}.",
  },
  steer_back: {
    en: "I can only help with this delivery.",
    hinglish: "Main sirf is delivery mein madad kar sakta hoon.",
    hi: "मैं सिर्फ़ इस डिलीवरी में मदद कर सकता हूँ।",
    ta: "இந்த டெலிவரிக்கு மட்டுமே என்னால் உதவ முடியும்.",
  },
  close_politely: {
    en: "I am sorry for the trouble. I will stop here. To talk to our team, reply AGENT.",
    hinglish: "Pareshani ke liye maaf kijiye. Main yahin rukta hoon. Hamari team se baat karne ke liye AGENT likhein.",
    hi: "परेशानी के लिए माफ़ कीजिए। मैं यहीं रुकता हूँ। हमारी टीम से बात करने के लिए AGENT लिखें।",
    ta: "சிரமத்திற்கு மன்னிக்கவும். இத்துடன் நிறுத்துகிறேன். எங்கள் குழுவிடம் பேச AGENT என அனுப்பவும்.",
  },
  hand_over: {
    en: "I have passed this to our team. A person will reply to you here.",
    hinglish: "Maine yeh hamari team ko de diya hai. Koi aapko yahin reply karega.",
    hi: "मैंने यह हमारी टीम को दे दिया है। कोई आपको यहीं जवाब देगा।",
    ta: "இதை எங்கள் குழுவிடம் ஒப்படைத்துள்ளேன். ஒருவர் இங்கேயே பதில் அளிப்பார்.",
  },
  opted_out: {
    en: "Done. You will not get any more messages from us.",
    hinglish: "Ho gaya. Ab aapko hamari taraf se koi message nahi aayega.",
    hi: "हो गया। अब आपको हमारी तरफ़ से कोई मैसेज नहीं आएगा।",
    ta: "முடிந்தது. இனி எங்களிடமிருந்து உங்களுக்கு எந்த செய்தியும் வராது.",
  },
};

const SLOT_NAMES = {
  en: { morning: "morning", afternoon: "afternoon", evening: "evening" },
  hinglish: { morning: "subah", afternoon: "dopahar", evening: "shaam" },
  hi: { morning: "सुबह", afternoon: "दोपहर", evening: "शाम" },
  ta: { morning: "காலை", afternoon: "மதியம்", evening: "மாலை" },
};
const LOCALES = { en: "en-IN", hinglish: "en-IN", hi: "hi-IN", ta: "ta-IN" };

// "2026-12-28" -> "Monday 28 December", in the customer's language.
function dateName(date, language) {
  if (!date) return "";
  const options = { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" };
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(LOCALES[language], options).replace(",", "");
}

// Fill one template with this order's details.
export function say(name, { conversation, state, language, now }) {
  const { proposal, last_done: last } = state;
  const { line1, landmark, city, pincode } = proposal?.payload ?? {};
  const values = {
    name: (conversation.customer_name ?? "").split(" ")[0],
    brand: conversation.brand,
    amount: Number(conversation.cod_amount), // Postgres sends "399.00" as text
    days: allowedDates(now).map((date) => dateName(date, language)).join(", "),
    date: dateName(proposal?.payload.date ?? state.date, language),
    slot: SLOT_NAMES[language][proposal?.payload.slot],
    done_date: dateName(last?.payload.date, language),
    done_slot: SLOT_NAMES[language][last?.payload.slot],
    address: [line1, landmark && `(${landmark})`, city, pincode].filter(Boolean).join(", ").replace(", (", " ("),
  };
  // The TMS may send a failure reason we have no question for. Then we just ask for a day.
  const text = (TEXT[name] ?? TEXT.ask_day)[language];
  return text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? "");
}

export const greeting = (brand) => `greeting_${brandConfig(brand).tone}`;
export const templateNames = Object.keys(TEXT);
export const templates = TEXT;
