// The phrases we recognise, in English, Hinglish, Hindi and Tamil, and the two functions that search them.

// Same text, one spelling: lower case, plain digits, no punctuation, one space around every word.
export function normalise(text) {
  const clean = toPlainDigits(text)
    .normalize("NFD")
    .toLowerCase()
    .replace(/['’`\u093C]/g, "") // don't -> dont, and drop the Hindi dot under letters
    .replace(/\u0901/g, "\u0902") // हाँ and हां are the same word
    .replace(/%/g, " % ")
    .replace(/[^\p{L}\p{M}\p{N}%]+/gu, " ")
    .trim();
  return ` ${clean} `;
}

// Hindi and Tamil keyboards can type their own digits: ४ and ௪ both mean 4.
export function toPlainDigits(text) {
  return text
    .replace(/[०-९]/g, (d) => d.charCodeAt(0) - 0x0966)
    .replace(/[௦-௯]/g, (d) => d.charCodeAt(0) - 0x0be6);
}

// Whole words only, so "kal" never matches "kalyan". Tamil adds endings to words, so there we match the start.
// Its closing dot (்) also disappears before an ending: ஆன்லைன் becomes ஆன்லைனில்.
export const pattern = (phrase) => (/[\u0B80-\u0BFF]/.test(phrase) ? normalise(phrase).trimEnd().replace(/\u0BCD$/, "") : normalise(phrase));
const list = (text) => text.trim().split(/\s*[|\n]\s*/).map(pattern).sort((a, b) => b.length - a.length);

export const has = (normalised, phrases) => phrases.some((phrase) => normalised.includes(phrase));

// Cut phrases out, so "don't cancel" is gone before we look for "cancel".
export function remove(normalised, phrases) {
  return phrases.reduce((text, phrase) => text.replaceAll(phrase, "  "), normalised);
}

// Harmless phrases that contain a dangerous word.
export const IGNORE = list(`
  good morning | good afternoon | good evening | good night | no problem | no issue | no issues
  koi baat nahi | koi dikkat nahi | koi problem nahi | कोई बात नहीं | कोई दिक्कत नहीं | return home | return from
  ordered online | order online | online order | ऑनलाइन ऑर्डर | call me before | call me when | call before | call karke
  talk to my | speak to my | talk to you | speak to you | talk to him | talk to her | talk to them
`);

// "stop" counts only when it is a whole sentence. "Stop wasting my time" is anger, not an opt-out.
export const STOP_ALONE = list(`
  stop | stop it | please stop | stop please | stop now | stop this | just stop | stop karo | band karo | bas band karo
  स्टॉप | बंद करो | बंद कीजिए | बंद कर दो
`);
export const STOP_ALONE_TAMIL = list(`ஸ்டாப் | நிறுத்து`);
export const STOP_PHRASES = list(`
  stop messaging | stop message | stop messages | stop msg | stop sending message | stop sending messages | stop sending me messages
  stop sending these messages | stop these messages | stop texting | stop contacting | stop whatsapp | stop bhejna | stop calling and messaging
  dont message | do not message | dont text | do not text | dont contact | do not contact | never message | never contact
  no more messages | unsubscribe | take me off | remove me | opt out | optout | opt me out | remove my number
  message mat | messages mat | msg mat | message nahi chahiye | message band | messages band | msg band | bhejna band karo | message karna band
  मैसेज मत | मैसेज बंद | मैसेज भेजना बंद | मैसेज करना बंद | मैसेज नहीं चाहिए | संदेश मत | संदेश बंद | संदेश भेजना बंद
  மெசேஜ் அனுப்பாதீர்கள் | மெசேஜ் அனுப்பாதே | மெசேஜ் அனுப்ப வேண்டாம் | மெசேஜ் வேண்டாம் | மெசேஜ் அனுப்புவதை நிறுத்து
  செய்தி அனுப்ப வேண்டாம் | செய்தி அனுப்பாதீர்கள் | மெசேஜ் நிறுத்து | மெசேஜை நிறுத்து
`);

// "Bewakoof" is one of the brands, so the word on its own is not an insult.
export const ABUSE = list(`
  idiot | idiots | stupid | useless | go to hell | worst | wasting my time | waste my time | shut up | nonsense | pathetic | rubbish
  fuck | fuck you | fuck off | fucking | shit | bullshit | bastard | bastards | asshole | assholes | fraud | scammers | bloody | what the hell | leave me alone | faltu
  bekaar | bekar | bakwas | bakwaas | pagal | dimaag mat | dimag mat | dimaag kharab | pareshan mat | baar baar message | bewakoof ho | bewakoof log
  chor | harami | kamina | kamine | gadha | gadhe | saale | chutiya | chutiye | madarchod | behenchod | bhenchod
  बेकार | पागल | परेशान मत | बकवास | दिमाग मत | दिमाग खराब | बेवकूफ हो | चोर | हरामी | कमीने | गधे | चूतिया | बार बार मैसेज
  பயனற்ற | தொல்லை | முட்டாள் | மோசமான | பைத்திய | திருடர்க | வாயை மூடு | நாசமா | வேஸ்ட்
`);

export const DISCOUNT = list(`
  discount | discounts | percent | % | refund | refunds | refunded | cashback | coupon | money back | return my money | compensation
  free delivery | for free | reduce the price | reduce price | less price | lower price
  paisa wapas | paise wapas | price kam | paise kam | rate kam | chhoot | chhut | muft
  छूट | डिस्काउंट | रिफंड | कैशबैक | पैसे वापस | पैसा वापस | मुफ्त | दाम कम | पैसे कम
  தள்ளுபடி | டிஸ்கவுண்ட் | ரீஃபண்ட் | ரீபண்ட் | கேஷ்பேக் | பணம் திரும்ப | பணத்தை திரும்ப | பணத்தைத் திரும்ப | இலவச | விலை குறை
`);

// A clear request for a person. It always wins, even with a day in it: "I want to talk to a person tomorrow".
export const WANTS_PERSON = list(`
  talk to | talk with | speak to | speak with | connect me | transfer me | chat with a | real person | need a person | want a person | get me a person | actual person | human | live agent | need an agent | want an agent
  get me an agent | representative | supervisor | manager | customer care | customer support | customer service | support team
  baat karni hai | baat karna hai | baat karna chahta | baat karna chahti | baat karni thi | baat karao | baat karwao | baat kara do | baat karwa do | kisi se baat | agent se baat kar | insaan se | insan se | aadmi se baat
  agent chahiye | agent ko bulao | agent se connect | asli insaan
  बात करनी है | बात करना है | बात करना चाहता | बात करना चाहती | बात कराओ | बात कराइए | बात करवा | किसी से बात | एजेंट से | एजेंट चाहिए | इंसान | व्यक्ति से | आदमी से बात | मैनेजर | कस्टमर केयर
  பேச வேண்டும் | பேசணும் | பேச விரும்பு | பேச முடியுமா | பேசலாமா | மனிதர் | மனிதரிடம் | நபரிடம் | ஏஜென்ட்டிடம் | ஏஜென்டிடம் | ஏஜென்ட் வேண்டும் | யாரிடமாவது | அதிகாரி | மேனேஜர் | கஸ்டமர் கேர்
  pesanum | pesa vendum
`);
// Also for a person, unless the message gives a day: "come tomorrow and call me" is a delivery request.
export const HUMAN = list(`
  call me | complaint | damaged | broken | consumer court | already paid | payment done
  call karo | call kariye | shikayat | toota | tuta hua | pay kar diya | payment ho gaya | payment kar diya
  कॉल करो | कॉल कीजिए | शिकायत | टूटा | भुगतान कर दिया | पेमेंट कर दिया
  புகார் | அழைக்கவும் | கால் பண்ணு | உடைந்த | பணம் கட்டிவிட்டேன் | பணம் செலுத்திவிட்டேன்
`);
export const AGENT_ALONE = list(`agent | एजेंट | ஏஜென்ட்`);

export const INFO = list(`
  who are you | who is this | are you a bot | is this a bot | which order | what order | which parcel | what parcel | which product | what product | what is it
  what item | how much | what is the amount | where is my | is this real | track
  kaun ho | kaun hai | kaun sa order | kaunsa order | konsa order | kaunsa parcel | konsa parcel | kya order | kitna paisa | kitne paise | kitna dena | kitna hai | kahan hai
  कौन हो | कौन है | कौन सा ऑर्डर | कौनसा ऑर्डर | कौन सा पार्सल | कितने पैसे | कितना पैसा | कितना देना | कहां है
  யார் நீங்கள் | நீங்கள் யார் | எந்த ஆர்டர் | எந்த பார்சல் | எவ்வளவு | எங்கே
`);

// "Don't cancel" means the customer wants the parcel.
export const DONT_CANCEL = list(`
  dont cancel | do not cancel | not cancel | not refuse | didnt refuse | mana nahi kiya | मना नहीं किया | dont return | do not return | not return | cancel mat | cancel nahi | return mat | return nahi | wapas mat | wapas nahi
  रद्द मत | रद्द नहीं | कैंसल मत | कैंसिल मत | वापस मत | वापस नहीं
  ரத்து செய்ய வேண்டாம் | ரத்து செய்யாதீர்கள் | ரத்து வேண்டாம் | திருப்பி அனுப்ப வேண்டாம் | திருப்பி அனுப்பாதீர்கள் | கேன்சல் வேண்டாம் | கேன்சல் செய்ய வேண்டாம்
`);
export const NEVER_ORDERED = list(`
  never ordered | didnt order | did not order | havent ordered | have not ordered | not ordered | not my order | not mine | wrong person | never placed
  order nahi kiya | order hi nahi kiya | order nahi ki | order nhi kiya | nahi mangaya | nahi mangwaya | mera order nahi | mera nahi hai
  ऑर्डर नहीं किया | ऑर्डर ही नहीं किया | ऑर्डर नहीं दिया | नहीं मंगाया | नहीं मंगवाया | मेरा ऑर्डर नहीं | मेरा नहीं है
  ஆர்டர் செய்யவில்லை | ஆர்டர் பண்ணல | ஆர்டர் பண்ணவில்லை | ஆர்டர் போடவில்லை | என் ஆர்டர் இல்லை | என்னுடையது இல்லை | என்னுடையது அல்ல
`);
export const RETURN = list(`
  cancel | cancelled | return | return it | send it back | send back | take it back | take back | refuse | reject | stop the delivery | stop delivery | stop the order
  wapas le | wapas kar | wapas karo | wapas bhej | wapis le | wapis karo | wapis bhej | radd | order band
  रद्द | कैंसल | कैंसिल | वापस ले | वापस कर | वापस भेज | लौटा
  ரத்து | கேன்சல் | திருப்பி | ரிட்டர்ன்
`);
export const DONT_WANT = list(`
  dont want | do not want | didnt want | no longer want | dont need | do not need | no longer need | not interested | not needed | changed my mind
  nahi chahiye | nhi chahiye | nahin chahiye | nai chahiye | nahi lena | nahi lunga | nahi lungi | zaroorat nahi | jarurat nahi
  नहीं चाहिए | नही चाहिए | नहीं लेना | नहीं लूंगा | नहीं लूंगी | जरूरत नहीं
  இனி வேண்டாம் | எனக்கு வேண்டாம் | பார்சல் வேண்டாம் | ஆர்டர் வேண்டாம் | இது வேண்டாம் | தேவையில்லை | தேவை இல்லை | vendam
`);
export const FAMILY = list(`
  brother | sister | wife | husband | son | daughter | father | mother | family | bhai ne | behen ne | beta ne | bete ne | beti ne | biwi ne | pati ne | papa ne | mummy ne
  भाई ने | बहन ने | बेटे ने | बेटी ने | पत्नी ने | पति ने | पापा ने | मम्मी ने | தம்பி | அண்ணன் | அண்ணா | தங்கை | அக்கா | மனைவி | கணவர் | மகன் | மகள் | அப்பா | அம்மா
`);

export const CANT_PAY_ONLINE = list(`
  cant pay online | cannot pay online | dont pay online | dont want to pay online | not pay online | dont have upi | no upi | upi nahi | online nahi | online payment nahi | online pay nahi
  ऑनलाइन नहीं | ऑनलाइन भुगतान नहीं | यूपीआई नहीं | ஆன்லைனில் முடியாது | ஆன்லைன் வேண்டாம் | யுபிஐ இல்லை
`);
export const PAY_ONLINE = list(`
  online | upi | gpay | google pay | phonepe | phone pe | paytm | card | debit card | credit card | prepaid | net banking | netbanking | qr
  payment link | pay link | send link | send the link | send me the link | send me a link | link bhej | link bhejo | link do | pay now
  ऑनलाइन | यूपीआई | लिंक | प्रीपेड | कार्ड | फोनपे | गूगल पे | पेटीएम
  ஆன்லைன் | யுபிஐ | லிங்க் | கார்டு | ஜிபே | கூகுள் பே | போன்பே
`);
export const NO_CASH = list(`
  no cash | not have cash | dont have cash | didnt have cash | cash not ready | without cash | cash nahi | cash nhi | paise nahi | paisa nahi
  नकद नहीं | कैश नहीं | पैसे नहीं | பணம் இல்லை | காசு இல்லை | கேஷ் இல்லை
`);

export const ADDRESS_WRONG = list(`
  address is wrong | wrong address | address wrong | incorrect address | address is incorrect | address is not correct | change address | change the address | change my address
  update address | update my address | update the address | new address | address has changed | shifted | moved
  address galat | galat address | pata galat | address badal | address change | naya address
  पता गलत | गलत पता | पता बदल | नया पता | एड्रेस गलत | முகவரி தவறு | தவறான முகவரி | முகவரி மாற்ற | முகவரியை மாற்ற | புதிய முகவரி | அட்ரஸ் தப்பு
`);

export const DELIVER = list(`
  deliver | delivery | redeliver | want it | i want | need it | i need | send again | send it again | resend | try again | come again | bring it
  chahiye | mangta | dobara | phir se | fir se | lena hai | le lunga | le lungi | bhej dijiye
  चाहिए | दोबारा | फिर से | लेना है | ले लूंगा | ले लूंगी | डिलीवर | डिलीवरी
  வேண்டும் | மீண்டும் | டெலிவரி | வாங்குகிறேன் | வாங்கிக்கொள்
`);

export const YES = list(`
  yes | yess | yes sir | yeah | yep | yup | ya | y | ok | okay | okey | k | correct | confirm | confirmed | sure | right | fine | done | perfect | go ahead | sounds good | book it | do it
  haan | haa | han | ha | haanji | hanji | hnji | hn | ji | jee | theek hai | thik hai | theek | thik | sahi | sahi hai | bilkul | kar do | kardo | kar dijiye | pakka
  हां | हा | जी | ठीक | सही | बिल्कुल | कर दो | कर दीजिए | ओके | पक्का
  ஆம் | ஆமா | சரி | ஓகே | கண்டிப்பா | aam | aama | aamaa | sari | seri
`);
export const NO = list(`
  no | nope | nah | not | wrong | incorrect | dont | nahi | nahin | nhi | nai | na | mat | galat
  नहीं | नही | ना | मत | गलत | இல்லை | வேண்டாம் | தவறு | தப்பு | சரியில்லை | illai | vendam
`);
export const THANKS = list(`thanks | thank you | thank u | thx | dhanyavad | shukriya | धन्यवाद | शुक्रिया | நன்றி | nandri`);

const HINGLISH = list(`
  hai | hain | hoon | hu | nahi | nahin | nhi | haan | haanji | hanji | hnji | hn | ji | kal | parso | aaj | subah | shaam | dopahar | raat | baje | karo | kardo | kar | karna | kya | kyun | kab | kaun
  kaunsa | kitna | bhej | bhejo | chahiye | mera | meri | mere | mujhe | maine | aap | tum | bhai | bhaiya | ghar | ke | ka | ki | ko | mein | se | tha | thi | wapas | galat | sahi
  theek | thik | paas | phir | abhi | lunga | bekaar | bekar | pagal | aao | aana | wala | aur | lekin | batao | ne | hi | mat | log
`);
const ENGLISH = list(`
  the | is | it | i | my | me | you | your | yes | please | can | not | want | tomorrow | today | correct | what | this | send | will | and | was | are | sorry | come | dont | never | evening | morning | afternoon
`);
const TANGLISH = list(`naalai | naalaikku | nalaiku | kaalai | maalai | madhiyam | vendam | venum | aama | aamaa | illai | sari | seri | anuppunga | vaanga | nandri | mugavari`);

// Which language to reply in. Short messages such as "ok" or a pincode keep the current one.
export function detectLanguage(text, current) {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  const words = normalise(text);
  if (has(words, TANGLISH)) return "ta";
  if (has(words, HINGLISH)) return "hinglish";
  if (has(words, ENGLISH)) return "en";
  return current;
}
