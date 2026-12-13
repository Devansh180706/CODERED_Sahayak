// Works out what the caller wants. Every reply is a line in phrases.json, so it has a recorded voice.
const SYMPTOMS = [['Fever', /fever|bukhar|बुखार/i], ['Cough', /cough|khansi|खांसी/i], ['Headache', /headache|sar dard|सिर दर्द/i], ['Stomach pain', /stomach|pet dard|पेट/i], ['Dizziness', /dizz|chakkar|चक्कर/i], ['Chest pain', /chest|seene|सीने|छाती|चेस्ट/i], ['Breathlessness', /breath|saans|सांस/i]]
export const findSymptoms = (t) => SYMPTOMS.filter(([, re]) => re.test(t)).map(([n]) => n)

// Sample doctors. Replace with the hospital's real list.
export const DOCTORS = [
  { id: 'general', name: 'Dr. Meera Iyer', dept: 'General Medicine', re: /iyer|meera|अय्यर|अइयर|मीरा|general|physician|जनरल|fever|cough|bukhar|khansi|बुखार|खांसी/i },
  { id: 'cardio', name: 'Dr. Rohan Mehta', dept: 'Cardiology', re: /mehta|rohan|मेहता|रोहन|cardio|heart|\bdil\b|दिल|हृदय|कार्डियो|हार्ट/i },
  { id: 'ortho', name: 'Dr. Arjun Rao', dept: 'Orthopaedics', re: /\brao\b|arjun|अर्जुन|ortho|\bbone|knee|joint|haddi|ghutn|हड्डी|घुटन|ऑर्थो|जोड़/i },
  { id: 'paeds', name: 'Dr. Neha Kapoor', dept: 'Paediatrics', re: /kapoor|neha|कपूर|नेहा|p(a)?ediatric|child (doctor|specialist)|बाल रोग|बच्चों|पीडियाट्रिक/i },
  { id: 'gyn', name: 'Dr. Farah Khan', dept: 'Gynaecology', re: /\bkhan\b|farah|फराह|फ़राह|gyn|pregnan|women|स्त्री|महिला|गायन/i },
  { id: 'neuro', name: 'Dr. Sanjay Menon', dept: 'Neurology', re: /menon|sanjay|मेनन|संजय|neuro|nerve|migraine|न्यूरो|माइग्रेन/i },
  { id: 'derma', name: 'Dr. Priya Nair', dept: 'Dermatology', re: /nair|priya|नायर|प्रिया|derma|\bskin|rash|त्वचा|स्किन|खुजली|khujli/i },
  { id: 'ent', name: 'Dr. Vikram Singh', dept: 'ENT', re: /singh|vikram|विक्रम|\bent\b|\bear\b|nose|throat|kaan|gala\b|कान|नाक|गले|गला/i },
  { id: 'eye', name: 'Dr. Anita Joseph', dept: 'Ophthalmology', re: /joseph|anita|अनीता|जोसेफ|ophthal|\beye|aankh|आँख|आंख/i },
]

export function parseDoctor(text, asked) {
  const found = DOCTORS.find((d) => d.re.test(text))
  if (found) return found.id
  return asked && /\bany\b|anyone|koi bhi|कोई भी/i.test(text) ? 'general' : null
}

const RELATIONS = [['Mother', /mother|\bmom\b|\bmum\b|mummy|\bmaa\b|मम्मी|माँ|माता/i], ['Father', /father|\bdad\b|papa|pitaji|पापा|पिता/i], ['Wife', /\bwife\b|biwi|patni|पत्नी|बीवी/i], ['Husband', /husband|\bpati\b|पति/i], ['Son', /\bson\b|\bbeta\b|bete|बेटा|बेटे/i], ['Daughter', /daughter|\bbeti\b|बेटी/i], ['Child', /\bchild\b|bach?cha|बच्चा|बच्चे/i], ['Grandparent', /grand(mother|father|ma|pa)|\bdad[ai]\b|\bnan[ai]\b|दादी|दादा|नानी|नाना/i], ['Sibling', /brother|sister|(mere|meri|apne|apni) (bhai|behen|bhaiya)|(मेरे|मेरी|अपने|अपनी) (भाई|बहन)/i]]
const SELF = /myself|for me|mere li(y)?e|apne li(y)?e|\bkhud\b|मेरे लिए|मेरे लिये|अपने लिए|खुद|ख़ुद/i
const SELF_ANSWER = /^\W*(me|self|mine|main|mujhe|mera|meri|मैं|मुझे|मेरा|मेरी)\W*(hi|ही)?\W*$/i
const FILLER = /\b(for|ke|liye|lie|ka|ki|naam|name|is|hai|hain|mera|meri|unka|unki|his|her|its|it's|my|ji|appointment)\b|के|लिए|लिये|का|की|नाम|है|हैं|मेरा|मेरी|उनका|उनकी|जी/gi

// Who the visit is for: the caller, or a family member (whose name may still be needed).
export function parseWho(text, asked) {
  const relation = RELATIONS.find(([, re]) => re.test(text))?.[0]
  if (relation) return { relation, name: '' }
  if (SELF.test(text) || (asked && SELF_ANSWER.test(text))) return { self: true }
  if (!asked) return null
  const name = text.replace(/[.,!?।]/g, ' ').replace(FILLER, (m) => (/^[\p{L}']+$/u.test(m) ? ' ' : m)).split(/\s+/).filter(Boolean)
  if (!name.length || name.length > 4 || /\d/.test(text) || yesOrNo(text) || namesATime(text) || intent(text) || parseDoctor(text)) return null
  return { name: name.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') }
}

export const SLOTS = {
  today: { day: 'today', time: '4:30 PM' },
  tom10: { day: 'tomorrow', time: '10:00 AM' },
  tom11: { day: 'tomorrow', time: '11:00 AM' },
}
const TOMORROW = /tomorrow|\bkal\b|कल/i
const MORNING = /morning|subah|सुबह/i
const ELEVEN = /\b11\b|eleven|gyarah|ग्यारह/i
export const namesATime = (t) => TOMORROW.test(t) || MORNING.test(t) || /today|\baaj\b|आज|shaam|evening|शाम|baje|बजे/i.test(t)
export function parseSlot(t) {
  const early = TOMORROW.test(t) || MORNING.test(t)
  if (!early) return 'today'
  return ELEVEN.test(t) ? 'tom11' : 'tom10'
}

const YES = ['yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'confirm', 'correct', 'right', 'done', 'haan', 'han', 'haa', 'ha', 'ji', 'theek', 'thik', 'sahi', 'bilkul', 'zaroor', 'हाँ', 'हां', 'हा', 'जी', 'ठीक', 'सही', 'बिल्कुल', 'ज़रूर', 'जरूर']
const NO = ['no', 'nope', 'nahi', 'nahin', 'nai', 'mat', 'change', 'wrong', 'cancel', 'नहीं', 'नही', 'मत', 'गलत', 'ग़लत']
// "Do it" in its many spellings: kar do, kardo, krdo, कर दीजिए, book karo, go ahead.
const GO = /\b(kar ?(do|dijiye|dijie|dena|de|lo)|kr ?(do|de)|krdu|karwa ?do|book (it|kar\w*|kr\w*)|go ahead|please do|do it|chalega)\b|कर ?(दो|दीजिए|दीजिये|दें|देना|लो)|करवा ?दो|बुक करो|बुक कीजिए|चलेगा/i
export function yesOrNo(text) {
  const t = text.toLowerCase().replace(/[.,!?।]/g, ' ')
  const w = t.split(/\s+/).filter(Boolean)
  if (!w.length || w.length > 7) return null
  if (w.some((x) => NO.includes(x))) return 'no'
  return w.some((x) => YES.includes(x)) || GO.test(t) ? 'yes' : null
}

// A 10-digit phone number or 14-digit ABHA ID said aloud, however it was spaced.
export function findNumber(text) {
  const plain = text.replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d)).replace(/(\d)[\s-]+(?=\d)/g, '$1')
  const n = plain.match(/(?<!\d)(\d{14}|\d{10})(?!\d)/)?.[1]
  if (!n) return null
  return n.length === 10 ? { label: 'Mobile number', value: `${n.slice(0, 5)} ${n.slice(5)}` } : { label: 'ABHA ID', value: n.replace(/(\d{2})(\d{4})(\d{4})(\d{4})/, '$1-$2-$3-$4') }
}

export function intent(text) {
  if (/cancel|reschedule|रद्द|कैंसल/i.test(text)) return 'human'
  if (/book|appointment|अपॉइंटमेंट|बुक|स्लॉट|slot/i.test(text)) return 'book'
  if (/queue|how long|\bwait|kitna time|kitni der|कतार|क्यू|कितनी देर|कितना टाइम/i.test(text)) return 'queue'
  if (/human|real person|talk to (a |some)|reception|insaan|इंसान|रिसेप्शन/i.test(text)) return 'human'
  if (/bring|document|kya lana|साथ (क्या )?ला|क्या लाना/i.test(text)) return 'documents'
  if (/thank|shukriya|dhanyava|धन्यवाद|शुक्रिया|थैंक/i.test(text)) return 'thanks'
  if (findSymptoms(text).length) return 'symptom'
  if (/^\W*(hi|hello|hey|namaste)\b|नमस्ते|हेलो/i.test(text)) return 'greet'
  return null
}
