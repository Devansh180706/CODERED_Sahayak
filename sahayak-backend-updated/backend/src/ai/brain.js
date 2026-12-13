// Scripted replies: used when the language model is unreachable, and for fixed safety messages.
const SAY = {
  emergency: {
    en: 'This may be an emergency. I am alerting hospital staff now. Call 108 for an ambulance, or hold the red SOS button. Stay with the patient.',
    hi: 'यह आपात स्थिति हो सकती है। मैं अभी अस्पताल के स्टाफ़ को सूचित कर रहा हूँ। एम्बुलेंस के लिए 108 पर कॉल करें। मरीज़ के साथ रहें।',
    hg: 'Yeh emergency ho sakti hai. Main abhi hospital staff ko alert kar raha hoon. Ambulance ke liye 108 call karein. Patient ke saath rahein.',
  },
  refuse: {
    en: "I can't share another person's records. They need to ask themselves, or give you consent at the reception desk.",
    hi: 'मैं किसी और की रिपोर्ट साझा नहीं कर सकता। उन्हें ख़ुद पूछना होगा या रिसेप्शन पर सहमति देनी होगी।',
    hg: 'Main kisi aur ki report share nahi kar sakta. Unhe khud poochna hoga ya reception par consent dena hoga.',
  },
  symptom: {
    en: 'I have noted that. Since when have you had it? Say "book appointment" when you want a slot.',
    hi: 'मैंने नोट कर लिया है। यह कब से है? समय लेने के लिए "अपॉइंटमेंट" कहें।',
    hg: 'Maine note kar liya. Yeh kab se hai? Slot chahiye to "appointment book karo" bolein.',
  },
  fallback: {
    en: 'I can book a visit, check your queue position, or explain a report. What do you need?',
    hi: 'मैं अपॉइंटमेंट बुक कर सकता हूँ, कतार बता सकता हूँ या रिपोर्ट समझा सकता हूँ। आपको क्या चाहिए?',
    hg: 'Main appointment book kar sakta hoon, queue bata sakta hoon, ya report samjha sakta hoon. Aapko kya chahiye?',
  },
  needLogin: {
    en: 'Please sign in so I can do that for you. If this is an emergency, call 108 or hold the red SOS button.',
    hi: 'कृपया साइन इन करें ताकि मैं यह कर सकूँ। आपात स्थिति में 108 पर कॉल करें या लाल SOS बटन दबाए रखें।',
    hg: 'Kripya sign in karein taaki main yeh kar sakoon. Emergency ho to 108 call karein ya red SOS button dabaye rakhein.',
  },
  noAppt: {
    en: 'You have no visit booked yet. Say "book appointment" and I will find the next free slot.',
    hi: 'अभी कोई अपॉइंटमेंट बुक नहीं है। "अपॉइंटमेंट बुक करें" कहें, मैं अगला खाली स्लॉट ढूँढ दूँगा।',
    hg: 'Abhi koi appointment book nahi hai. "Appointment book karo" bolein, main agla khaali slot dhoondh dunga.',
  },
  staffJoined: {
    en: 'A hospital staff member has joined this call and will speak with you now.',
    hi: 'अस्पताल का एक स्टाफ़ सदस्य इस कॉल पर आ गया है और अब आपसे बात करेंगे।',
    hg: 'Hospital ka ek staff member is call par aa gaya hai, ab woh aapse baat karenge.',
  },
  noSlots: {
    en: 'I could not find a free slot right now. A staff member will help you at the reception desk.',
    hi: 'अभी कोई खाली स्लॉट नहीं मिला। रिसेप्शन पर स्टाफ़ आपकी मदद करेगा।',
    hg: 'Abhi koi khaali slot nahi mila. Reception par staff aapki madad karega.',
  },
}
export const say = (key, lang) => SAY[key][lang] || SAY[key].en

export const T = {
  booked: ({ doctor, dept, time, day, prep }, lang) => ({
    en: `Done. You are booked with ${doctor}, ${dept}, ${day} at ${time}. ${prep}`,
    hi: `हो गया। ${day} ${time} बजे ${doctor}, ${dept} में आपका अपॉइंटमेंट है। ${prep}`,
    hg: `Ho gaya. ${day} ${time} par ${doctor}, ${dept} mein aapka appointment hai. ${prep}`,
  })[lang],
  already: ({ doctor, dept, time, day }, lang) => ({
    en: `You already have a visit with ${doctor}, ${dept}, ${day} at ${time}.`,
    hi: `आपका ${day} ${time} बजे ${doctor}, ${dept} में अपॉइंटमेंट पहले से है।`,
    hg: `Aapka ${day} ${time} par ${doctor}, ${dept} mein appointment pehle se hai.`,
  })[lang],
  queue: ({ position, etaMin }, lang) => ({
    en: `You are number ${position} in the queue, about ${etaMin} minutes to go.`,
    hi: `आप कतार में ${position} नंबर पर हैं, लगभग ${etaMin} मिनट बाकी हैं।`,
    hg: `Aap queue mein number ${position} par hain, lagbhag ${etaMin} minute baaki hain.`,
  })[lang],
  prep: (prep) => prep,
}

const SYMPTOMS = [['Fever', /fever|bukhar|बुखार/i], ['Cough', /cough|khansi|खांसी/i], ['Headache', /headache|sar dard|सिर दर्द/i], ['Stomach pain', /stomach|pet dard|पेट/i], ['Dizziness', /dizz|chakkar|चक्कर/i], ['Chest pain', /chest|seene|सीने|छाती|चेस्ट/i], ['Breathlessness', /breath|saans|सांस/i]]
export const findSymptoms = (t) => SYMPTOMS.filter(([, re]) => re.test(t)).map(([n]) => n)

export function intent(text) {
  if (/book|appointment|अपॉइंटमेंट|बुक|स्लॉट|slot/i.test(text)) return 'booked'
  if (/queue|how long|wait|kitna time|कतार|number kab/i.test(text)) return 'queue'
  if (/prepare|preparation|fasting|bring|kya laana|क्या लाना/i.test(text)) return 'prep'
  if (findSymptoms(text).length) return 'symptom'
  return null
}
