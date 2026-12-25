import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'

/**
 * A network between a phone and the server that a test can spoil. Unlike the
 * browser's own "offline" switch, it also covers the ways signal is bad rather
 * than gone, and the service worker can't tell it from the real thing.
 */
type Signal =
  | 'good'
  /** Every connection is cut. */
  | 'none'
  /** Connections open, and then nothing arrives: one bar in a basement. */
  | 'stuck'
  /** The first part of every answer arrives, and then nothing. */
  | 'half'
  /** A Wi-Fi sign-in page answers everything, as hotels and airports do. */
  | 'portal'

export interface Network {
  url: string
  set: (signal: Signal) => void
  /** Loses single requests: `which` gets the path, and how many times it has been asked for. */
  lose: (which: (path: string, time: number) => boolean) => void
  close: () => Promise<void>
}

export async function startNetwork(server: string): Promise<Network> {
  let signal: Signal = 'good'
  let isLost = (_path: string, _time: number) => false
  const asked = new Map<string, number>()
  const sockets = new Set<Socket>()

  const answer = (incoming: IncomingMessage, outgoing: ServerResponse) => {
    if (signal === 'none') return void incoming.socket.destroy()
    if (signal === 'stuck') return
    if (signal === 'portal') {
      outgoing.writeHead(200, { 'Content-Type': 'text/html' })
      return void outgoing.end('<!doctype html><title>Guest Wi-Fi</title><h1>Welcome to Guest Wi-Fi</h1>')
    }
    const path = incoming.url!
    asked.set(path, (asked.get(path) ?? 0) + 1)
    if (isLost(path, asked.get(path)!)) {
      // Not a cut connection: browsers quietly try those again by themselves.
      outgoing.writeHead(503)
      return void outgoing.end()
    }
    const { host: _, ...headers } = incoming.headers
    const onward = request(`${server}${incoming.url}`, { method: incoming.method, headers }, (reply) => {
      outgoing.writeHead(reply.statusCode ?? 502, reply.headers)
      if (signal !== 'half') return void reply.pipe(outgoing)
      const parts: Buffer[] = []
      reply.on('data', (part: Buffer) => parts.push(part))
      reply.on('end', () => {
        const whole = Buffer.concat(parts)
        outgoing.write(whole.subarray(0, whole.length / 2))
      })
    })
    onward.on('error', () => outgoing.destroy())
    incoming.pipe(onward)
  }

  const listener = createServer(answer)
  listener.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  await new Promise<void>((resolve) => listener.listen(0, '127.0.0.2', resolve))
  const { port } = listener.address() as AddressInfo

  return {
    url: `http://127.0.0.2:${port}`,
    set: (next) => {
      signal = next
      // Connections that are still open would carry on as if nothing had changed.
      for (const socket of sockets) socket.destroy()
    },
    lose: (which) => {
      isLost = which
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy()
        listener.close(() => resolve())
      }),
  }
}
