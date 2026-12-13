import { config } from './config.js'

const pad = (n) => String(n).padStart(2, '0')
const clean = (s) => s.replace(/[  ]/g, ' ')

export function parts(date, zone = config.hospital.tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const o = {}
  for (const p of f.formatToParts(date)) o[p.type] = p.value
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second }
}

export function todayStr(date = new Date(), zone = config.hospital.tz) {
  const p = parts(date, zone)
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

// Wall-clock time in the hospital's zone -> a real instant.
export function zonedToUtc(dateStr, hh, mm, zone = config.hospital.tz) {
  const [y, m, d] = dateStr.split('-').map(Number)
  const want = Date.UTC(y, m - 1, d, hh, mm)
  let guess = want
  for (let i = 0; i < 2; i++) {
    const p = parts(new Date(guess), zone)
    guess -= Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - want
  }
  return new Date(guess)
}

export const fmtTime = (date, zone = config.hospital.tz) =>
  clean(new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true }).format(date))

export const clockLabel = (date = new Date(), zone = config.hospital.tz) =>
  clean(new Intl.DateTimeFormat('en-IN', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: true }).format(date))

export const fmtDate = (date, zone = config.hospital.tz) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: zone, day: '2-digit', month: 'short', year: 'numeric' }).format(date)

export const OPD = { open: 9 * 60, close: 18 * 60, slot: 15 }

// Every OPD slot instant from today for `days` days.
export function* opdGrid(days = 3) {
  const today = todayStr()
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i)
    for (let min = OPD.open; min < OPD.close; min += OPD.slot) {
      yield { t: zonedToUtc(d, Math.floor(min / 60), min % 60), date: d, dayIndex: i }
    }
  }
}

const WORDS = { today: { en: 'today', hi: 'आज', hg: 'aaj' }, tomorrow: { en: 'tomorrow', hi: 'कल', hg: 'kal' } }
export function dayWord(date, lang = 'en') {
  const d = todayStr(new Date(date))
  const today = todayStr()
  if (d === today) return WORDS.today[lang]
  if (d === addDays(today, 1)) return WORDS.tomorrow[lang]
  return fmtDate(new Date(date))
}
