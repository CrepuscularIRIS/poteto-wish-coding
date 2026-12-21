import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, existsSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = join(process.env.DSBOT_APP, 'resources/app/node_modules/@deepseek-ai/dsh-llm-pi-ai/lib')
const file = join(dir, 'index.js')
const backup = file + '.before-team-direct'
const original = readFileSync(existsSync(backup) ? backup : file,'utf8')
if (createHash('sha256').update(original).digest('hex') !== 'e956da3d7300e1426e13e14f47e6f981dd1ca345633a406568ee5058ad93e9d8')
  throw Error('Unsupported pi-ai build')
const patched = "import {directRoute, orderedStream} from './direct-keys.mjs'\n" + original
  .replace('async *streamWithSnapshot(options, snapshot) {', `async *streamWithSnapshot(options, snapshot) {
    const profile = this.profileOf(snapshot, options.provider)
    const model = this.modelOf(snapshot, options.provider, options.model)
    const pool = directRoute(options.provider, model, profile.apiKeyEnv)
    yield* orderedStream(pool, options.signal, ref => this.teamAttempt(options, snapshot, ref))
  }
  async *teamAttempt(options, snapshot, ref) {`)
  .replace('const apiKey = await this.config.resolveApiKey(options.provider, profile);',
    'const apiKey = await this.config.resolveApiKey(options.provider, ref ? {...profile, apiKeyEnv:ref} : profile);')
  .replace('...profileOptions(profile, reasoning, apiKey),', `...profileOptions(profile, reasoning, apiKey),
          ...(ref && options.provider === 'team-kimi' ? {onPayload: p => ({...p, thinking: reasoning === 'off' ? {type:'disabled'} : {type:'enabled', effort:reasoning ?? 'high'}})} : {}),`)
const current = readFileSync(file,'utf8')
if (current !== original && current !== patched) throw Error('Unexpected local changes')
if (!existsSync(backup)) writeFileSync(backup, original, { flag:'wx', mode:0o600 })
const modulePath = join(dir,'direct-keys.mjs')
copyFileSync(new URL('./direct-keys.mjs',import.meta.url), modulePath+'.next')
renameSync(modulePath+'.next',modulePath)
writeFileSync(file+'.next', patched, {mode:0o600})
renameSync(file+'.next',file)
