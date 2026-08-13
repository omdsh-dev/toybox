/**
 * Shared MCP stdio test client (newline-delimited JSON, MCP protocol).
 * Spawns a plugin server and exposes initialize / tools/list / tools/call.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'
import { resolve } from 'node:path'

export interface McpResponse {
  result?: any
  error?: { code: number; message: string }
}

export class McpClient {
  private child: ChildProcess
  private rl: ReturnType<typeof createInterface>
  private pending = new Map<number, (m: McpResponse) => void>()
  private seq = 0

  constructor(serverRelativePath: string, env: NodeJS.ProcessEnv = {}) {
    const server = resolve(serverRelativePath)
    this.child = spawn(process.execPath, [server], {
      stdio: ['pipe', 'pipe', 'inherit'],
      env: { ...process.env, ...env },
    })
    this.rl = createInterface({ input: this.child.stdout })
    this.rl.on('line', (line) => {
      const msg = JSON.parse(line) as McpResponse & { id?: number }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        this.pending.get(msg.id)!(msg)
        this.pending.delete(msg.id)
      }
    })
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<McpResponse> {
    const id = ++this.seq
    return new Promise((res, rej) => {
      this.pending.set(id, res)
      this.child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id)
          rej(new Error(`timeout: ${method}`))
        }
      }, 8000)
    })
  }

  async initialize(): Promise<void> {
    const r = await this.send('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'toybox-test', version: '0' },
    })
    if (!r.result?.serverInfo) throw new Error('initialize failed')
  }

  async toolNames(): Promise<string[]> {
    const r = await this.send('tools/list')
    return (r.result?.tools ?? []).map((t: { name: string }) => t.name)
  }

  async call(name: string, args: Record<string, unknown> = {}): Promise<McpResponse> {
    return this.send('tools/call', { name, arguments: args })
  }

  async callText(name: string, args: Record<string, unknown> = {}): Promise<string> {
    const r = await this.call(name, args)
    if (r.result?.isError) throw new Error(`tool ${name} error: ${r.result.content?.[0]?.text}`)
    return r.result?.content?.[0]?.text ?? ''
  }

  async close(): Promise<void> {
    this.rl.close()
    this.child.stdin!.end()
    if (this.child.exitCode === null) this.child.kill()
    await new Promise((res) => this.child.once('close', res))
  }
}
