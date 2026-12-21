// Installed inside this Desktop's pi-ai adapter. Never send a second key to a
// user-edited endpoint, or replay a stream after any assistant/tool output.
export const routes = {
  'team-ds': ['https://opencode.ai/zen/go/v1', 'deepseek-v4.1-flash', 2],
  'team-glm': ['https://open.bigmodel.cn/api/anthropic', 'glm-5.4', 3, 60],
  'team-kimi': ['https://api.kimi.com/coding', 'k3.1-pro', 2],
  'team-m4': ['https://api.minimax.cn/anthropic', 'MiniMax-M4', 1]
}
const states = new Map()

export function directRoute(provider, model, ref) {
  const route = Object.hasOwn(routes, provider) && routes[provider]
  const primary = provider.toUpperCase().replaceAll('-', '_') + '_API_KEY'
  if (!route || ref !== primary || model.id !== route[1] || model.baseUrl !== route[0]) return
  if (!states.has(provider)) states.set(provider, Array.from({length: route[2]}, (_, i) => ({
    ref: i ? primary + '_' + (i + 1) : primary, until: 0, starts: [], rpm: route[3]
  })))
  return states.get(provider)
}

function delay(error) {
  if (!error) return 0
  if (['AUTH', 'MISSING_CREDENTIAL', 'INVALID_CREDENTIAL'].includes(error.code)) return 300000
  if (['QUOTA', 'ACCOUNT_QUOTA', 'RATE_LIMIT'].includes(error.code) ||
      /^(401|402|403|429)\b/.test(error.message ?? '')) return 60000
  return 0
}

export async function* orderedStream(pool, signal, send, now = Date.now) {
  if (!pool) return yield* send()
  let last
  for (const slot of pool) {
    signal?.throwIfAborted()
    const t = now()
    if (slot.until > t) continue
    if (slot.rpm) {
      slot.starts = slot.starts.filter(x => x > t - 60000)
      if (slot.starts.length >= slot.rpm) continue
      slot.starts.push(t)
    }
    let sent = false, usage
    try {
      for await (const chunk of send(slot.ref)) {
        if (!sent && chunk.type === 'usage') { usage = chunk; continue }
        const ms = chunk.type === 'finish' && chunk.reason?.kind === 'error' && delay(chunk.reason.failure)
        if (!sent && ms && !signal?.aborted) {
          slot.until = now() + ms
          last = { usage, chunk }
          break
        }
        if (usage) { yield usage; usage = undefined }
        sent = true
        yield chunk
      }
      if (sent) return
      if (!slot.until || slot.until <= t) {
        if (usage) yield usage
        return
      }
    } catch (error) {
      const ms = delay(error)
      if (sent || signal?.aborted || !ms) throw error
      slot.until = now() + ms
      last = { error }
    }
  }
  if (last?.error) throw last.error
  if (last?.usage) yield last.usage
  yield last?.chunk ?? { type: 'finish', reason: { kind: 'error', failure: {
    code: 'RATE_LIMIT', message: 'All configured keys are cooling down or at their per-minute limit.'
  } } }
}
