import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { config, hasOpenAI } from '../config.js'
import { embed } from './openai.js'

// Static texts (knowledge base, red-flag exemplars) are embedded once and cached on disk.
const cache = new Map()
let loaded = false
let timer
const file = () => (config.dataFile === ':memory:' ? null : path.join(path.dirname(path.resolve(config.dataFile)), 'embeddings.json'))
const key = (t) => crypto.createHash('sha1').update(`${config.embedModel}|${t}`).digest('hex')

function load() {
  if (loaded) return
  loaded = true
  try { const f = file(); if (f && fs.existsSync(f)) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) cache.set(k, v) } catch { /* start empty */ }
}
function persist() {
  clearTimeout(timer)
  timer = setTimeout(() => { try { const f = file(); if (f) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(Object.fromEntries(cache))) } } catch { /* ignore */ } }, 500)
  timer.unref?.()
}

export async function embedCached(texts) {
  load()
  const missing = [...new Set(texts.filter((t) => !cache.has(key(t))))]
  if (missing.length) {
    const vecs = await embed(missing)
    missing.forEach((t, i) => cache.set(key(t), vecs[i]))
    persist()
  }
  return texts.map((t) => cache.get(key(t)))
}

export const cosine = (a, b) => {
  let d = 0, na = 0, nb = 0
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return d / (Math.sqrt(na) * Math.sqrt(nb) || 1)
}

export { hasOpenAI }
