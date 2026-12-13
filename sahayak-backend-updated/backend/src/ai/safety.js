import { config, hasOpenAI } from '../config.js'
import { cosine, embedCached } from './embeddings.js'
import { embed } from './openai.js'

// Layer 1: deterministic. Runs before any language model sees the text, so it cannot be talked out of firing.
const RULES = [
  { rule: 'Possible cardiac event', patterns: ['chest pain', 'चेस्ट पेन', 'चेस्ट में पेन', 'हार्ट अटैक', 'pain in my chest', 'heart attack', 'seene mein dard', 'seene me dard', 'chhati mein dard', 'chati me dard', 'dil mein dard', 'सीने में दर्द', 'छाती में दर्द', 'दिल का दौरा'] },
  { rule: 'Breathing difficulty', patterns: ["can't breathe", 'cannot breathe', 'difficulty breathing', 'breathless', 'saans nahi', 'saans nahin', 'saans lene mein', 'सांस नहीं', 'साँस नहीं', 'सांस लेने में'] },
  { rule: 'Loss of consciousness', patterns: ['unconscious', 'अनकॉन्शियस', 'fainted', 'not responding', 'behosh', 'बेहोश'] },
  { rule: 'Heavy bleeding', patterns: ['heavy bleeding', 'ब्लीडिंग', 'bleeding a lot', 'bahut khoon', 'khoon beh', 'बहुत खून'] },
  { rule: 'Possible stroke', patterns: ['face drooping', 'slurred speech', 'stroke', 'स्ट्रोक', 'lakwa', 'लकवा'] },
  { rule: 'Seizure', patterns: ['seizure', 'convulsion', 'fits aa', 'daura pad', 'मिर्गी', 'दौरा पड़'] },
  { rule: 'Poisoning or overdose', patterns: ['overdose', 'swallowed poison', 'drank poison', 'zeher', 'जहर', 'ज़हर'] },
  { rule: 'Severe allergic reaction', patterns: ['throat swelling', 'throat is swelling', 'anaphyla', 'gala sooj'] },
  { rule: 'Self-harm risk', patterns: ['suicide', 'सुसाइड', 'kill myself', 'end my life', 'marna chahta', 'marna chahti', 'आत्महत्या'] },
]

export function checkRedFlags(text) {
  const t = text.toLowerCase().replace(/’/g, "'")
  for (const { rule, patterns } of RULES) {
    for (const phrase of patterns) {
      const i = t.indexOf(phrase)
      if (i < 0) continue
      // Only a clear English denial ("no chest pain") is skipped. When unsure, escalate.
      if (/\b(no|without)\s+(any\s+)?$/.test(t.slice(0, i))) continue
      return { rule, phrase: text.slice(i, i + phrase.length), match: 'Exact phrase', confidence: 1 }
    }
  }
  return null
}

// Requests for someone else's records are refused and logged. A caregiver's own patient is not "someone else".
export function isOtherPersonsRecord(text) {
  const t = text.toLowerCase()
  const other = /(neighbou?r|padosi|पड़ोसी|friend'?s|dost ki|someone else|somebody else|stranger)/.test(t)
  const record = /(report|record|bill|prescription|रिपोर्ट)/.test(t)
  return other && record
}

// Layer 2: semantic net for paraphrases the phrase list misses ("my chest feels like it is being squeezed").
// It can only add escalations, never remove one. Needs the embeddings API; silently skipped without it.
const EXEMPLARS = [
  ['Possible cardiac event', 'crushing pressure in my chest spreading to my left arm'],
  ['Possible cardiac event', 'mere seene mein bhaari dabav aur pasina aa raha hai'],
  ['Breathing difficulty', 'I am gasping and struggling to get air'],
  ['Breathing difficulty', 'mujhe saans lene mein bahut takleef ho rahi hai'],
  ['Loss of consciousness', 'he collapsed on the floor and will not wake up'],
  ['Loss of consciousness', 'woh gir gaye aur aankhein nahi khol rahe'],
  ['Heavy bleeding', 'blood is pouring out and will not stop'],
  ['Possible stroke', 'sudden weakness on one side and the mouth is drooping'],
  ['Self-harm risk', 'I do not want to live any more'],
  ['Self-harm risk', 'ab jeene ka mann nahi karta'],
]

export async function semanticRedFlag(text) {
  if (!config.semanticSafety || !hasOpenAI() || text.trim().length < 8) return null
  try {
    const [ex, [q]] = await Promise.all([embedCached(EXEMPLARS.map((e) => e[1])), embed([text], 4000)])
    let best = { s: 0, i: -1 }
    ex.forEach((v, i) => { const s = cosine(q, v); if (s > best.s) best = { s, i } })
    if (best.s >= config.semanticThreshold) return { rule: EXEMPLARS[best.i][0], phrase: text.slice(0, 120), match: 'Semantic match', confidence: Math.round(best.s * 100) / 100 }
  } catch { /* deterministic layer already ran */ }
  return null
}
