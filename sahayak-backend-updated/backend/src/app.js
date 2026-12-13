import path from 'node:path'
import fs from 'node:fs'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { config, hasOpenAI, hasSmallest } from './config.js'
import { initDb } from './db.js'
import { optionalAuth } from './security.js'
import { makeSeed, refreshDemoDay } from './seed.js'
import { router as publicRoutes } from './routes/public.js'
import { router as sosRoutes } from './routes/sos.js'
import { router as authRoutes } from './routes/auth.js'
import { router as patientRoutes } from './routes/patient.js'
import { router as callRoutes } from './routes/calls.js'
import { router as staffRoutes } from './routes/staff.js'
import { router as eventRoutes } from './routes/events.js'

export function createApp() {
  initDb(makeSeed, refreshDemoDay)
  const app = express()
  app.set('trust proxy', 1)
  app.disable('x-powered-by')
  app.use(helmet({ contentSecurityPolicy: false }))
  app.use(cors({ origin: config.corsOrigins }))
  app.use('/api', rateLimit({ windowMs: 60000, limit: config.rateLimitPerMin, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests' } }))
  app.use(express.json({ limit: '100kb' }))
  app.use('/api', optionalAuth)

  app.use('/api/events', eventRoutes)
  app.use('/api/auth', authRoutes)
  app.use('/api/sos', sosRoutes)
  app.use('/api/patient', patientRoutes)
  app.use('/api/calls', callRoutes)
  app.use('/api/staff', staffRoutes)
  app.use('/api', publicRoutes)
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

  // Optional: serve the built website (web/dist) from the same origin.
  if (config.staticDir && fs.existsSync(config.staticDir)) {
    const dir = path.resolve(config.staticDir)
    app.use(express.static(dir))
    app.get('*', (_req, res) => res.sendFile(path.join(dir, 'index.html')))
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.status) return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) })
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' })
    console.error(err)
    res.status(500).json({ error: 'Something went wrong' })
  })
  return app
}

export const features = () => ({ voice: hasSmallest(), ai: hasOpenAI() })
