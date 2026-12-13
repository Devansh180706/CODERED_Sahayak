import { createApp, features } from './app.js'
import { config } from './config.js'
import { flush } from './db.js'

const app = createApp()
const server = app.listen(config.port, () => {
  const f = features()
  console.log(`Sahayak backend on http://localhost:${config.port}`)
  console.log(`  Smallest AI voice (STT/TTS): ${f.voice ? 'on' : 'OFF (no SMALLEST_API_KEY)'}`)
  console.log(`  OpenAI ${config.chatModel} agent + embeddings: ${f.ai ? 'on' : 'OFF (no OPENAI_API_KEY), scripted replies only'}`)
  console.log(`  OTP mode: ${config.otpMode} | staff open sign-up: ${config.staffOpenSignup} | data: ${config.dataFile}`)
})

const stop = () => { flush(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref() }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
