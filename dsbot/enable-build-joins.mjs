import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, statSync, realpathSync } from 'node:fs'
import { join, basename } from 'node:path'
import { homedir } from 'node:os'
import { compile, marker } from './team.mjs'

// Deliberately opt in by passing exact project roots. Pin the owner, room and
// directory outside the workspace so a group prompt cannot authorize new paths.
const app = process.env.DSBOT_APP || join(homedir(), '.local/opt/dsbot-0.4.15')
const host = join(app, 'resources/app/node_modules/ds-bot/src/host')
const data = process.env.DS_BOT_DATA || join(homedir(), '.ds-bot')
const state = JSON.parse(readFileSync(join(data, 'bot/state.json')))
const { templates } = compile()
const grants = process.argv.slice(2).map(path => {
  const dir = realpathSync.native(path)
  const room = Object.values(state.rooms).find(r => r.workDir === dir && r.name === basename(dir))
  if (!room?.notice?.startsWith(marker) || room.mode !== 'admin' ||
      !state.mainBotIds.includes(room.admin) || room.permission !== 'workspace-write' ||
      state.bots[room.admin]?.name !== 'Lead' || room.extraDirs?.length) throw Error('Expected managed project')
  const { dev, ino } = statSync(dir)
  return { id:room.id, dir, dev, ino, admin:room.admin, model:templates.build.model }
})
if (!grants.length) throw Error('Specify the managed project directories to preauthorize')

const file = join(host, 'tools.js')
const original = readFileSync(file, 'utf8')
if (createHash('sha256').update(original).digest('hex') !== 'e069fa8e55ec4b26bf471d093e4b1cd062d197968b26c31ab27b18894d937be9')
  throw Error('Expected the original DS Bot 0.4.15 tools.js')
const patched = "import { projectBuilds } from './project-builds.mjs'\n" + original
  .replace('  installBuiltinPacks(rt)', '  installBuiltinPacks(rt)\n  const builds = projectBuilds(rt)')
  .replace('        return `Created ${bot.name}', '        const buildHint = await builds.created(exec, bot)\n        return `Created ${bot.name}')
  .replace('It is greeting the user now.`', 'It is greeting the user now.${buildHint ?? ""}`')
  .replace('} else if (joining.length > 0 && targetDir !== undefined) {',
    '} else if (joining.length > 0 && targetDir !== undefined && !builds.claim(exec, args, room, joining)) {')
if (!patched.includes('builds.created(') || !patched.includes('builds.claim(')) throw Error('Host hook mismatch')
const policy = readFileSync(new URL('./build-joins.mjs', import.meta.url), 'utf8')
writeFileSync(file+'.before-build-joins', original, { flag:'wx', mode:0o600 })
writeFileSync(join(host,'project-builds.mjs'), policy + '\nexport const projectBuilds = rt => buildJoins(rt, ' + JSON.stringify(grants) + ')\n', { flag:'wx', mode:0o600 })
writeFileSync(file+'.next', patched, { flag:'wx', mode:0o600 })
renameSync(file+'.next', file)
console.log('Enabled project Build joins for', grants.length, 'groups on next launch')
