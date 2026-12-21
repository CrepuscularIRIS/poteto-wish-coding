import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { homedir } from 'node:os'
import { mkdirSync } from 'node:fs'

// Use the pinned Linux desktop engine only while Desktop is closed.
// Its private launch URL and cookie stay in this process.
export async function withBot(home, workspace, fn) {
  const root = resolve(process.env.DSBOT_APP || join(homedir(), '.local/opt/dsbot-0.4.15'), 'resources')
  const app = join(root, 'app')
  const { HostProcess } = await import(pathToFileURL(join(app, 'src/host-process.mjs')))
  for (const dir of [home, workspace]) mkdirSync(dir, { recursive: true, mode: 0o700 })
  const host = new HostProcess({
    entry: join(app, 'src/host.mjs'), cwd: workspace,
    env: {
      ...process.env, DS_BOT_TELEMETRY_DISABLED: '1', DSH_TELEMETRY_DISABLED: '1',
      DSH_HOME: home, DS_BOT_WORKSPACE: workspace, DS_BOT_PORT: '0', DS_BOT_RUNTIME_DIR: root
    },
    pnpm: join(app, 'node_modules/pnpm/bin/pnpm.mjs'), onFailure: () => {}, output: () => {}
  })
  try {
    const { url } = await host.start()
    const { origin, hostname } = new URL(url)
    if (hostname !== '127.0.0.1') throw Error('Expected a local engine')
    const login = await fetch(url, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
    if (!cookie) throw Error('Local engine did not issue a session cookie')
    const api = async (endpoint, payload = {}) => {
      const resp = await fetch(origin + '/api/bot', {
        method: 'POST', headers: { 'content-type': 'application/json', cookie, origin },
        redirect: 'error', body: JSON.stringify({ endpoint, payload }), signal: AbortSignal.timeout(60000)
      })
      if (!resp.ok) throw Error(endpoint + ' HTTP ' + resp.status)
      const r = await resp.json()
      if (!r.ok) throw Error(endpoint + ' ' + r.error?.message)
      return r.value
    }
    return await fn(api)
  } finally {
    await host.stop()
  }
}
