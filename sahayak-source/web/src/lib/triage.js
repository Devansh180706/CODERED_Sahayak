// Turns what an SOS caller says into what the hospital should get ready.
// Plain keyword rules, listed most urgent first. They suggest preparation; a clinician decides.
// Not clinically reviewed.
const RULES = [
  { id: 'selfharm', label: 'Self-harm risk', clip: 'sos_selfharm', prep: ['Emergency doctor', 'Psychiatry on call', 'Someone to stay with the patient'],
    re: /suicide|kill myself|end my life|marna chaht|jaan de|आत्महत्या|सुसाइड|मरना चाहत/ },
  { id: 'resus', label: 'Airway, breathing or consciousness', clip: 'sos_resus', prep: ['Resuscitation bay', 'Oxygen and airway kit', 'Emergency physician'],
    re: /not breathing|can'?t breathe|cannot breathe|breathless|difficulty breathing|unconscious|faint|not responding|collapsed|choking|drown|throat.*swell|saans|behosh|सांस|साँस|बेहोश|अनकॉन्शियस|डूब/ },
  { id: 'cardiac', label: 'Possible heart attack', clip: 'sos_cardiac', prep: ['Cath lab on standby', 'ECG and defibrillator', 'Cardiologist'],
    re: /chest pain|pain in (my |the |his |her )?chest|heart attack|seene (mein|me) dard|chh?ati (mein|me) dard|सीने में दर्द|छाती में दर्द|चेस्ट (में )?पेन|हार्ट अटैक|दिल का दौरा/ },
  { id: 'stroke', label: 'Possible stroke', clip: 'sos_stroke', prep: ['CT scanner held free', 'Stroke team', 'Note time symptoms began'],
    re: /stroke|face (is )?drooping|slurred|lakwa|paraly|लकवा|स्ट्रोक|पैरालिसिस/ },
  { id: 'trauma', label: 'Injury or heavy bleeding', clip: 'sos_ot', prep: ['Operation theatre on standby', 'Trauma surgeon and anaesthetist', 'Blood bank'],
    re: /accident|bleeding|blood|fracture|broken|fell|fall(en)? (from|down)|head injury|stab|gun ?shot|crush|injur|khoon|chot|gir ga[yi]|haddi|tut ga|एक्सीडेंट|दुर्घटना|खून|ब्लीडिंग|फ्रैक्चर|चोट|गिर ग|हड्डी|टूट/ },
  { id: 'labour', label: 'Labour or pregnancy emergency', clip: 'sos_labour', prep: ['Labour room', 'Obstetrician', 'Obstetric theatre on standby'],
    re: /labou?r|pregnan|delivery|water broke|contraction|garbh|प्रेग्नेंट|प्रेगनेंसी|गर्भ|डिलीवरी|लेबर|प्रसव/ },
  { id: 'burns', label: 'Burns', clip: 'sos_team', prep: ['Burns bed', 'IV fluids', 'Emergency physician'], re: /\bburn|\bjal ga|जल ग|आग लग|करंट|electric shock/ },
  { id: 'poison', label: 'Poisoning, overdose or bite', clip: 'sos_team', prep: ['Antidotes and antivenom', 'Emergency physician', 'ICU informed'],
    re: /poison|overdose|zeher|snake|saanp|dog bite|ज़हर|जहर|साँप|सांप|कुत्ते ने काट/ },
  { id: 'seizure', label: 'Seizure', clip: 'sos_team', prep: ['Resuscitation bay', 'Emergency physician'], re: /seizure|convulsion|\bfits\b|daura|मिर्गी|दौरा पड़/ },
  { id: 'unclear', label: 'Problem needs assessment', clip: 'sos_team', prep: ['Emergency doctor at the door', 'Emergency bed'], re: /(?!)/ },
]

export function triage(text) {
  const t = text.toLowerCase().replace(/’/g, "'")
  const found = RULES.filter(({ re }) => {
    const m = re.exec(t)
    return m && !/\b(no|without)\s+(any\s+)?$/.test(t.slice(0, m.index)) // "no bleeding"
  }).map((r) => r.id)
  return found.length ? found : ['unclear']
}

export function preparation(ids) {
  const rules = RULES.filter((r) => ids.includes(r.id))
  return { labels: rules.map((r) => r.label), prep: [...new Set(rules.flatMap((r) => r.prep))], clip: rules[0]?.clip }
}
