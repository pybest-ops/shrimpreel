import { spawn, type ChildProcess } from 'node:child_process'
import { request } from 'node:http'
import { createServer, connect, type AddressInfo } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// 起真实的 server.mjs 子进程发终止信号，验证它会自己退出。
// 背景：镜像里 node 是 1 号进程，内核会丢弃 1 号进程没有登记处理程序的信号，而 @cloudflare/containers 休眠时只发 SIGTERM。
// 不处理的话容器永不休眠，按开机时长计费。容器里跑的是 Linux，这里在开发机上测的是同一份处理逻辑。
const entry = fileURLToPath(new URL('../../containers/postprocess/server.mjs', import.meta.url))
const BOOT_TIMEOUT_MS = 10_000

async function freePort() {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as AddressInfo
  await new Promise<void>((resolve) => probe.close(() => resolve()))
  return port
}

// 等到 /health 能访问才算启动完成
async function startServer(env: Record<string, string> = {}) {
  const port = await freePort()
  const child = spawn(process.execPath, [entry], { env: { ...process.env, PORT: String(port), ...env }, stdio: 'ignore' })
  try {
    const deadline = Date.now() + BOOT_TIMEOUT_MS
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`server exited early with code ${child.exitCode}`)
      try {
        if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return { child, port }
      } catch {
        // 还没监听，稍后重试
      }
      await delay(50)
    }
    throw new Error(`server did not start within ${BOOT_TIMEOUT_MS}ms`)
  } catch (error) {
    child.kill('SIGKILL')
    throw error
  }
}

// 自己调用 process.exit 退出时 code 是退出码；没有处理信号、被信号杀死时 code 为 null、signal 是信号名
function exitStatus(child: ChildProcess) {
  return new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once('exit', (code, signal) => resolve({ code: code ?? null, signal: signal ?? null }))
  })
}

// POST /process 一次，带上 64 字节的请求体，返回状态码
function postProcess(port: number) {
  return new Promise<number | null>((resolve) => {
    const req = request({ host: '127.0.0.1', port, method: 'POST', path: '/process?label=probe' }, (res) => {
      res.resume()
      resolve(res.statusCode ?? null)
    })
    req.on('error', () => resolve(null))
    req.end(Buffer.alloc(64))
  })
}

describe('postprocess 容器的终止信号', () => {
  it('收到 SIGTERM 后自行退出（退出码 0），不是被信号杀死', async () => {
    const { child } = await startServer()
    child.kill('SIGTERM')
    expect(await exitStatus(child)).toEqual({ code: 0, signal: null })
  }, 15_000)

  it('调用方留着空闲的 keep-alive 连接时也及时退出', async () => {
    const { child, port } = await startServer()
    const socket = connect(port, '127.0.0.1')
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve)
      socket.once('error', reject)
    })
    const responded = new Promise<void>((resolve) => socket.once('data', () => resolve()))
    socket.write(`GET /health HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: keep-alive\r\n\r\n`)
    await responded

    const started = Date.now()
    child.kill('SIGTERM')
    // server 的 keep-alive 空闲超时是 5 秒，退出时不主动关掉空闲连接的话要等这么久
    expect(await exitStatus(child)).toEqual({ code: 0, signal: null })
    expect(Date.now() - started).toBeLessThan(3_000)
    socket.destroy()
  }, 15_000)

  it('有请求没处理完时最多等 SHUTDOWN_GRACE_MS，到点就退出', async () => {
    const graceMs = 800
    // /process 先把请求体落盘再跑 ffmpeg。没配签名凭据时会直接 500，所以打开测试证书；
    // 请求体发一半不结束，请求就一直停在读 body 这一步
    const { child, port } = await startServer({ SHUTDOWN_GRACE_MS: String(graceMs), C2PA_ALLOW_TEST_CERT: '1' })
    // 请求体发一半不结束的那个请求
    const startPending = () => {
      const pending = request({ host: '127.0.0.1', port, method: 'POST', path: '/process?label=test', headers: { 'transfer-encoding': 'chunked' } })
      pending.on('error', () => {})
      pending.write(Buffer.alloc(64))
      return pending
    }
    let pending = startPending()
    // 它开始处理后实例进入 busy：再发一个 /process 要拿到 503 busy，才说明它确实停在处理中。
    // 探测请求偶尔会抢先被处理（返回非 503），这时前一个请求已被 503 拒绝：销毁它，重发一个
    const deadline = Date.now() + 10_000
    for (;;) {
      await delay(100)
      if ((await postProcess(port)) === 503) break
      pending.destroy()
      if (Date.now() > deadline) throw new Error('no /process request became busy')
      pending = startPending()
    }

    const started = Date.now()
    child.kill('SIGTERM')
    expect(await exitStatus(child)).toEqual({ code: 0, signal: null })
    const elapsed = Date.now() - started
    expect(elapsed).toBeGreaterThanOrEqual(graceMs - 100)
    expect(elapsed).toBeLessThan(5_000)
    pending.destroy()
  }, 20_000)
})
