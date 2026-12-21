import { isDeepStrictEqual } from 'node:util'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { realpathSync, statSync, lstatSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { withBot } from './host.mjs'
import { compile, marker, includesCore, projectName, managedWorkers, readyBuilds, workerSettings, packChanges, expertQuota, roomNotice } from './team.mjs'

const home = resolve(process.env.DS_BOT_DATA || join(homedir(), '.ds-bot'))
const workspace = resolve(process.env.DS_BOT_WORKSPACE || join(homedir(), 'DS Bot'))
const shell = process.env.DS_BOT_SHELL_DATA || join(homedir(), '.config', 'DS Bot')
if (home === join(homedir(), '.ds-bot') && lstatSync(join(shell, 'SingletonLock'), { throwIfNoEntry: false })) {
  throw Error('Quit DS Bot Desktop before changing this team')
}
const args = process.argv.slice(2)
const pairs = new Set(args.filter(x => x.startsWith('--ready-pair=')).map(x => x.slice('--ready-pair='.length)))
const projects = args.filter(x => !x.startsWith('--ready-pair=')).map(real => realpathSync(real))
for (const name of pairs) if (!projects.some(p => projectName(p) === name)) throw Error('Unknown project ' + name)
if (!projects.length || projects.some(p => !statSync(p).isDirectory()) ||
    new Set(projects.map(projectName)).size !== projects.length) throw Error('Pass distinct project directories')
const { bots, skills, pack, notice, templates, optional } = compile()
const library = [...skills, pack]
const differs = (actual, expected) => Object.entries(expected).some(([key, value]) => !isDeepStrictEqual(actual[key], value))
await withBot(home, workspace, async api => {
  const s = await api('state', { locale: 'zh-CN' })
  if (Object.keys(s.work.turns).length || s.work.activeRooms.length) throw Error('Team is busy')
  const { presets } = await api('presets')
  const main = s.bots.find(b => b.id === s.mainBotId)
  const fresh = !s.rooms.length && s.bots.length === 1 && main?.name === 'Chief' && !main.instructions && !main.model
  if (!fresh && !main?.instructions?.startsWith(marker)) throw Error('Expected an empty or managed DS Bot team')
  for (const spec of [...bots, templates.build]) {
    if (!s.models.some(m => m.ref === spec.model && !m.needsKey)) throw Error('Unavailable model ' + spec.model)
    if (!presets.some(p => p.id === spec.agentPreset && !p.broken)) throw Error('Unavailable preset ' + spec.agentPreset)
  }
  for (const spec of bots) {
    const match = s.bots.find(b => b.name === spec.name)
    if (match && !match.instructions?.startsWith(marker)) throw Error('Unmanaged name ' + spec.name)
  }
  const required = bots.filter(b => !optional.includes(b.name))
  const requiredIds = required.map(spec => s.bots.find(b => b.name === spec.name)?.id)
  for (const workDir of projects) {
    const room = s.rooms.find(r => r.name === projectName(workDir))
    if (!room) continue
    if (!room.notice?.startsWith(marker) || room.workDir !== workDir || !includesCore(room, requiredIds)) {
      throw Error('Existing group differs from managed group ' + room.name)
    }
  }
  const workers = managedWorkers(s.bots, main.id)
  const lanes = new Map([...pairs].map(name => [name, readyBuilds(name, s.rooms, workers, s.bots, templates.build)]))
  for (const skill of library) {
    const old = s.capabilities.find(c => c.name === skill.name)
    if (old && !old.description?.startsWith(marker)) throw Error('Unmanaged skill ' + skill.name)
  }
  for (const skill of library) {
    const old = s.capabilities.find(c => c.name === skill.name)
    if (!old || differs(old, skill)) await api('capability-save', skill)
  }
  // create_bot omits agentPreset, so the native preference controls new recruits.
  const defaultBotPreset = templates.build.agentPreset
  if (s.prefs?.defaultBotPreset !== defaultBotPreset) await api('set-prefs', { defaultBotPreset })
  const attach = async bot => {
    for (const change of packChanges(bot, pack)) await api('bot-capability', { botId: bot.id, ...change })
  }
  const hasPack = b => b?.capabilities?.includes(pack.name) && !packChanges(b, pack).length
  for (const b of workers) {
    const settings = workerSettings(b, templates)
    if (differs(b, settings)) await api('update-bot', { id: b.id, ...settings })
    await attach(b)
  }
  const ids = []
  for (const spec of bots) {
    let bot = spec.name === 'Lead' ? main : s.bots.find(b => b.name === spec.name)
    if (!bot) bot = await api('create-bot', spec)
    if (differs(bot, spec)) await api('update-bot', { id: bot.id, ...spec })
    ids.push(bot.id)
    await attach(bot)
  }
  for (const pair of lanes.values()) {
    for (const lane of pair) {
      if (lane.id) continue
      const b = await api('create-bot', { ...templates.build, name: lane.name })
      lane.id = b.id
      if (b.permission !== templates.build.permission) {
        await api('update-bot', { id: b.id, permission: templates.build.permission })
      }
      workers.push({ ...b, permission: templates.build.permission })
      await attach(b)
    }
  }
  const membersFor = name => [...ids, ...(lanes.get(name) ?? []).map(b => b.id)]
  let idle = 0
  for (let i = 0; i < 120; i++) {
    await sleep(1000)
    const final = await api('state')
    const busy = Object.keys(final.work.turns).length || Object.values(final.activity).some(x => x !== 'idle')
    idle = busy ? 0 : idle + 1
    if (idle < 3) continue
    if (final.prefs?.defaultBotPreset !== defaultBotPreset ||
        workers.some(w => {
          const b = final.bots.find(b => b.id === w.id)
          return !b || !hasPack(b) || differs(b, workerSettings(w, templates))
        })) {
      throw Error('Check the default and existing worker presets')
    }
    for (const skill of library) {
      const item = final.capabilities.find(c => c.name === skill.name)
      if (!item || differs(item, skill)) throw Error('Check saved skill ' + skill.name)
    }
    for (const [i, spec] of bots.entries()) {
      const b = final.bots.find(b => b.id === ids[i])
      if (!b || differs(b, spec) || !hasPack(b) || ((b.waiting || b.blocked) && !expertQuota(b)))
        throw Error('Check Bot settings and availability for ' + spec.name)
    }
    for (const pair of lanes.values()) {
      for (const { id, name } of pair) {
        const b = final.bots.find(b => b.id === id)
        if (!b || b.waiting || b.blocked || b.model !== templates.build.model ||
            b.permission !== templates.build.permission || !hasPack(b)) throw Error('Build not ready: ' + name)
      }
    }
    const expert = final.bots.find(b => b.name === 'Expert' && ids.includes(b.id))
    const effectiveNotice = roomNotice(notice, expert)
    if (expertQuota(expert)) console.warn('Expert configured but unavailable (HTTP 402). Other members will cover.')
    for (const workDir of projects) {
      const name = projectName(workDir)
      const settings = { notice: effectiveNotice, workDir, mode: 'admin', admin: main.id, permission: 'workspace-write' }
      const members = membersFor(name)
      let room = final.rooms.find(r => r.name === name)
      if (!room) room = await api('create-room', { name, members, admin: main.id, greet: false })
      const add = members.filter(id => !room.members.includes(id))
      if (add.length || differs(room, settings)) await api('update-room', { id: room.id, ...settings, add })
      console.log('Configured', name)
    }
    const saved = await api('state')
    for (const workDir of projects) {
      const room = saved.rooms.find(r => r.name === projectName(workDir))
      if (!room || differs(room, { notice: effectiveNotice, workDir, mode: 'admin', admin: main.id, permission: 'workspace-write' }) ||
          !includesCore(room, membersFor(room.name))) throw Error('Check group ' + workDir)
    }
    const { dsBotDefault } = await api('presets')
    if (dsBotDefault?.effective?.id !== defaultBotPreset) {
      console.warn('Host fallback differs from the managed preset:', dsBotDefault?.effective?.id, defaultBotPreset)
    }
    console.log('Verified configuration of', ids.length, 'core Bots and', workers.length, 'workers,', projects.length, 'groups,', skills.length, 'skills per Bot')
    return
  }
  throw Error('Check pending Bot activity')
})
