import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { config } from './config.js'

let state = null
let file = null
let timer = null

export const db = () => state

export function initDb(makeSeed, refresh) {
  file = config.dataFile === ':memory:' ? null : path.resolve(config.dataFile)
  if (file && fs.existsSync(file)) {
    try { state = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { state = null }
  }
  if (!state) state = makeSeed()
  state.meta ??= {}
  state.meta.jwtSecret ??= crypto.randomBytes(32).toString('hex')
  refresh?.(state)
  flush()
  return state
}

export function resetDb(makeSeed) {
  const keep = state?.meta?.jwtSecret
  state = makeSeed()
  state.meta.jwtSecret = keep || crypto.randomBytes(32).toString('hex')
  flush()
  return state
}

export function flush() {
  clearTimeout(timer)
  if (!file || !state) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state))
  fs.renameSync(tmp, file)
}

export function save() {
  if (!file) return
  clearTimeout(timer)
  timer = setTimeout(flush, 200)
  timer.unref?.()
}
