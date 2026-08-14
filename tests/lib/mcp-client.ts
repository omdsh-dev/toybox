/** Official MCP 2.0 stdio client pinned to the 2026-07-28 protocol. */
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { resolve } from 'node:path'

export interface McpResponse {
  result?: any
  error?: { code: number; message: string }
}

export class McpClient {
  private server: string
  private env: NodeJS.ProcessEnv
  private client?: Client
  private transport?: StdioClientTransport

  constructor(serverRelativePath: string, env: NodeJS.ProcessEnv = {}) {
    this.server = resolve(serverRelativePath)
    this.env = env
  }

  async initialize(): Promise<void> {
    this.transport = new StdioClientTransport({
      command: process.execPath,
      args: [this.server],
      env: { ...process.env, ...this.env },
      stderr: 'pipe',
    })
    this.client = new Client(
      { name: 'toybox-test', version: '1.0.0' },
      { versionNegotiation: { mode: { pin: '2026-07-28' } } },
    )
    await this.client.connect(this.transport)
    if (this.client.getProtocolEra() !== 'modern' || !this.client.getDiscoverResult()) {
      throw new Error('modern server/discover failed')
    }
  }

  async toolNames(): Promise<string[]> {
    if (!this.client) throw new Error('client not initialized')
    return (await this.client.listTools()).tools.map(tool => tool.name)
  }

  async call(name: string, args: Record<string, unknown> = {}): Promise<McpResponse> {
    if (!this.client) throw new Error('client not initialized')
    try {
      return { result: await this.client.callTool({ name, arguments: args }) }
    } catch (error) {
      return { error: { code: -1, message: error instanceof Error ? error.message : String(error) } }
    }
  }

  async callText(name: string, args: Record<string, unknown> = {}): Promise<string> {
    const response = await this.call(name, args)
    if (response.error) throw new Error(`tool ${name} error: ${response.error.message}`)
    if (response.result?.isError) throw new Error(`tool ${name} error: ${response.result.content?.[0]?.text}`)
    return response.result?.content?.find((item: { type: string }) => item.type === 'text')?.text ?? ''
  }

  async close(): Promise<void> {
    if (this.client) await this.client.close().catch(async () => this.transport?.close())
    else if (this.transport) await this.transport.close()
  }
}
