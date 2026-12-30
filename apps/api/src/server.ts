import 'dotenv/config'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import { createClient } from '@supabase/supabase-js'
import { registerCvRoutes } from './cv'
import { registerBillingRoutes } from './billing'
import { registerNotificationRoutes } from './notifications'
import { registerMarketing } from './marketing'
import { registerShareRoutes } from './share'
import { registerPartnerWebhooks } from './partnerWebhooks'
import { registerSitemaps } from './sitemap'
import { registerSimRoutes } from './sim'
import { registerSimAdminRoutes } from './simAdmin'
import { registerKitAdminRoutes } from './kitAdmin'
import { registerCodeRoutes } from './code'
import { pooledExecutor, setExecutor } from '@jobprep/code'
import { startSweep } from './sweep'

const app = Fastify({ logger: true, trustProxy: true })

const allowedOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
await app.register(cors, { origin: allowedOrigins })
// Slows down guessing and flooding. Real people stay far below this, and the Bachs webhook is left alone.
await app.register(rateLimit, {
  max: 300,
  timeWindow: '1 minute',
  allowList: (req) => req.url === '/health' || req.url === '/billing/webhook',
})
app.addHook('onSend', async (_req, reply) => {
  reply.header('X-Content-Type-Options', 'nosniff')
  reply.header('Referrer-Policy', 'strict-origin-when-cross-origin')
})

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

// Every route except /health needs a valid Supabase access token
app.addHook('preHandler', async (req, reply) => {
  if (req.method === 'OPTIONS' || req.url === '/health' || req.url === '/billing/webhook' || req.url === '/billing/config' || req.url.startsWith('/notifications/') || req.url.startsWith('/s/') || req.url.startsWith('/sitemap') || req.url.startsWith('/share/')) return
  const token = req.headers.authorization?.replace('Bearer ', '')
  if (!token) return reply.code(401).send({ error: 'Missing token' })
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return reply.code(401).send({ error: 'Invalid token' })
  ;(req as any).user = data.user
})

registerCvRoutes(app, supabase)
registerBillingRoutes(app, supabase)
registerNotificationRoutes(app, supabase)
registerMarketing(app, supabase)
registerShareRoutes(app, supabase)
registerPartnerWebhooks(app, supabase)
registerSitemaps(app, supabase)
const sim = registerSimRoutes(app, supabase)
registerSimAdminRoutes(app, supabase)
// Candidate code runs in worker threads, so a stuck or heavy run cannot slow down every other request.
// The built server has the worker as its own file next to it; while developing, the package finds its own.
setExecutor(pooledExecutor(import.meta.url.endsWith('.js') ? { workerFile: new URL('./codeWorker.js', import.meta.url) } : {}))
registerKitAdminRoutes(app, supabase)
registerCodeRoutes(app, supabase, sim.finalize)
startSweep(supabase, sim.finalize, app.log)

app.get('/health', async () => ({ ok: true }))

const port = Number(process.env.PORT ?? 3000)
await app.listen({ port, host: '0.0.0.0' })