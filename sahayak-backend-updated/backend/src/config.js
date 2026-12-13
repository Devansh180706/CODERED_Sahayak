import 'dotenv/config'

const e = process.env
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v))
const num = (v, d) => (v === undefined || v === '' || Number.isNaN(+v) ? d : +v)
const isProd = e.NODE_ENV === 'production'

export const config = {
  isProd,
  port: num(e.PORT, 8000),
  corsOrigins: (e.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((s) => s.trim()).filter(Boolean),
  staticDir: e.STATIC_DIR || '',
  dataFile: e.DATA_FILE || 'data/db.json',

  // Secrets: only ever read from the environment.
  smallestKey: e.SMALLEST_API_KEY || '',
  openaiKey: e.OPENAI_API_KEY || '',
  smallestBase: e.SMALLEST_BASE_URL || 'https://api.smallest.ai/waves/v1',
  openaiBase: e.OPENAI_BASE_URL || 'https://api.openai.com/v1',
  geminiKey: e.GEMINI_API_KEY || '',
  geminiBase: e.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta',
  geminiModel: e.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  voice: e.SMALLEST_VOICE || 'meher',
  ttsModel: e.SMALLEST_TTS_MODEL || 'lightning_v3.1_pro_10_26',
  chatModel: e.OPENAI_CHAT_MODEL || 'gpt-5-nano',
  embedModel: e.OPENAI_EMBED_MODEL || 'text-embedding-3-small',

  jwtSecret: e.JWT_SECRET || '',
  otpMode: e.OTP_MODE || (isProd ? 'strict' : 'demo'),
  smsWebhook: e.SMS_WEBHOOK_URL || '',
  staffOpenSignup: bool(e.STAFF_OPEN_SIGNUP, !isProd),
  requireAuthForAi: bool(e.REQUIRE_AUTH_FOR_AI, false),
  rateLimitPerMin: num(e.RATE_LIMIT_PER_MIN, 240),
  aiRateLimitPerMin: num(e.AI_RATE_LIMIT_PER_MIN, 40),

  hospital: {
    name: e.HOSPITAL_NAME || 'Sahayak Demo Hospital',
    lat: num(e.HOSPITAL_LAT, 12.9716),
    lng: num(e.HOSPITAL_LNG, 77.5946),
    tz: e.HOSPITAL_TZ || 'Asia/Kolkata',
  },
  sosRadiusKm: num(e.SOS_RADIUS_KM, 5),
  fleetRelative: bool(e.FLEET_RELATIVE, true),
  avgConsultMin: num(e.AVG_CONSULT_MIN, 10),

  semanticSafety: bool(e.SEMANTIC_SAFETY, true),
  semanticThreshold: num(e.SEMANTIC_THRESHOLD, 0.55),
  outboundSimMs: num(e.OUTBOUND_SIM_MS, 5000),
  outboundWebhook: e.OUTBOUND_CALL_WEBHOOK || '',
}

export const hasOpenAI = () => !!config.openaiKey
export const hasSmallest = () => !!config.smallestKey
