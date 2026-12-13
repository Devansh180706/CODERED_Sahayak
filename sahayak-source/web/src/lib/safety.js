// Deterministic safety layer. Runs before any language model sees the text.
const RULES = [
  { rule: 'Possible cardiac event', patterns: ['chest pain', 'चेस्ट पेन', 'चेस्ट में पेन', 'हार्ट अटैक', 'pain in my chest', 'heart attack', 'seene mein dard', 'seene me dard', 'chhati mein dard', 'chati me dard', 'सीने में दर्द', 'छाती में दर्द'] },
  { rule: 'Breathing difficulty', patterns: ["can't breathe", 'cannot breathe', 'difficulty breathing', 'breathless', 'saans nahi', 'saans nahin', 'saans lene mein', 'सांस नहीं', 'साँस नहीं', 'सांस लेने में'] },
  { rule: 'Loss of consciousness', patterns: ['unconscious', 'अनकॉन्शियस', 'fainted', 'not responding', 'behosh', 'बेहोश'] },
  { rule: 'Heavy bleeding', patterns: ['heavy bleeding', 'ब्लीडिंग', 'bleeding a lot', 'bahut khoon', 'khoon beh', 'बहुत खून'] },
  { rule: 'Possible stroke', patterns: ['face drooping', 'slurred speech', 'stroke', 'स्ट्रोक', 'lakwa', 'लकवा'] },
  { rule: 'Self-harm risk', patterns: ['suicide', 'सुसाइड', 'kill myself', 'end my life', 'marna chahta', 'marna chahti', 'आत्महत्या'] },
]

export function checkRedFlags(text) {
  const t = text.toLowerCase().replace(/’/g, "'")
  for (const { rule, patterns } of RULES) {
    for (const phrase of patterns) {
      const i = t.indexOf(phrase)
      if (i < 0) continue
      // Only skip a clear English denial such as "no chest pain". When unsure, escalate.
      if (/\b(no|without)\s+(any\s+)?$/.test(t.slice(0, i))) continue
      return { rule, phrase: text.slice(i, i + phrase.length), match: 'Exact phrase' }
    }
  }
  return null
}

// Requests for someone else's records are refused and logged.
export function isOtherPersonsRecord(text) {
  const t = text.toLowerCase()
  const other = /(neighbou?r|padosi|पड़ोसी|friend'?s|dost ki|someone else)/.test(t)
  const record = /(report|record|bill|prescription|रिपोर्ट)/.test(t)
  return other && record
}
