// Server-Sent Events hub. Staff see everything; a patient sees only their own events;
// an anonymous SOS caller sees only their own alert (by its unguessable id).
const clients = new Set()

export function addClient(req, res, scope) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  res.write('retry: 3000\n\n')
  const c = { res, scope }
  clients.add(c)
  const beat = setInterval(() => res.write(': keep-alive\n\n'), 25000)
  beat.unref?.()
  req.on('close', () => { clearInterval(beat); clients.delete(c) })
  send(c, 'ready', { scope: scope.kind })
}

const send = (c, type, data) => c.res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`)

export function publish(type, data, to = {}) {
  for (const c of clients) {
    const s = c.scope
    if ((to.staff && s.kind === 'staff') || (to.patientId && s.patientId === to.patientId) || (to.sosId && s.sosId === to.sosId)) send(c, type, data)
  }
}

export const clientCount = () => clients.size
