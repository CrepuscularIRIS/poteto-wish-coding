import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { readFileSync } from 'node:fs'

const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const roles = load('team.json')
const { rules } = load('./catalog/pstack.json')
const examples = load('./catalog/poteto.json')
const labels = {
  playbooks: '定位复杂故障、性能回退、视觉差异或分阶段交付时，选择复现、对照与恢复步骤',
  principles: '共享状态有争用、重试有副作用或接口迁移有风险时，核对边界与不变量',
  skills: '需要架构评估、并行拆分、测试设计或技术写作时，选择对应实践',
  benny: '收到外部缺陷工单，需要分诊或提炼复现步骤时使用',
  support: '需要设计执行角色、审查注释或配置自动分诊时使用',
  examples: '需要具体案例来改进实验或比较不同工作方法时，查 Poteto 场景'
}
const line = key => key + ' — ' + rules[key].prompt.replace('Leave live UI checks to Desktop.', 'Check live UI when available. State any coverage gaps.')
export const marker = '[DS Bot Dev]'
export function projectName(workDir) {
  return basename(workDir)
}

export function includesCore(room, ids) {
  return ids.every(id => id && room.members.includes(id))
}

export function managedWorkers(roster, mainId) {
  return roster.filter(b => !b.private && b.instructions?.startsWith(marker) &&
    (b.createdBy === mainId || (!b.createdBy && b.role === roles.build.role && / Build [1-9]\d*$/.test(b.name))))
}

// Reserve only explicitly selected project lanes. Count a legacy bare "Build 1"
// only inside its own room, never by a global roster match.
export function readyBuilds(name, rooms, workers, roster, template) {
  const room = rooms.find(r => r.name === name)
  const local = workers.filter(b => room?.members.includes(b.id) &&
    /(?:^| )Build [1-9]\d*$/.test(b.name) && b.model === template.model &&
    !b.workDir && !b.extraDirs?.length && !b.blocked &&
    (b.permission ?? template.permission) === template.permission &&
    !rooms.some(r => r !== room && r.members.includes(b.id)))
  const reserved = local.slice(0, 2).map(b => ({ id: b.id, name: b.name }))
  for (let i = 1; reserved.length < 2; i++) {
    const label = name + ' Build ' + i
    if (label.length > 40) throw Error('Project name too long for Build pair')
    if (reserved.some(b => b.name === label || b.name === 'Build ' + i)) continue
    const existing = roster.find(b => b.name === label)
    if (existing && !(workers.includes(existing) && !existing.createdBy &&
        existing.instructions === template.instructions && existing.model === template.model &&
        !existing.workDir && !existing.extraDirs?.length && !existing.blocked &&
        (!existing.permission || existing.permission === template.permission) &&
        !rooms.some(r => r.members.includes(existing.id)))) throw Error('Build name unavailable: ' + label)
    reserved.push({ name: label, id: existing?.id })
  }
  return reserved
}

export function packChanges(bot, pack) {
  const changes = bot.capabilities?.includes(pack.name) ? [] : [{ name: pack.name, attached: true, mode: 'always' }]
  for (const name of pack.items) {
    if (bot.packs?.includes(name)) changes.push({ name, attached: false })
  }
  return changes
}

export function workerSettings(bot, templates) {
  return {
    agentPreset: templates.build.agentPreset,
    permission: bot.permission ?? templates.build.permission,
    instructions: workerInstructions(bot, templates)
  }
}

// Only migrate exact stock Build/Scout templates from previous releases.
// Fingerprints keep the obsolete prompts out of both the catalog and live instructions.
const oldWorkers = new Set([
  'llGq0PENzmhNQecqZeDoQ-GaGWXMie2EBP7uAVta1MM',
  '9N1Gk59XHW8u_gpTynWCGT83GuTjc_zFinZiHFT68So',
  '3L6IkrP4YYlfkhrSGYQWI4Cf0fRoIXAFXG9EUXdUnn8',
  '23-7xbwgzSL9miUhippbD3T5gNlPYtsq_vl_hluAyao',
  'G2vMeH1cuuqsHBhe-eZo0ICTyshpkGvjq82cQsSJY58',
  'Wtm0rBGaNB8cc2UpL1STOzC4xIFt0hc-mCSgcGriebY',
  '7zexUsKNo-tt7bo5D76SHkqKbj5TcIY5wIM-GOCPQtw',
  'uDJhiFuFjLlBP7K7gYSyXGCuzZ8v7h65j_1-FaghXgA',
  'RGILEatLX3tcpdtC8jDEp4aklcp36UR65ojIxJR8OLY',
  'pb19HUCJcYWwzQS6IuufCW5e169pKvl4A4k-7Nk59BE',
  'ZX9eLE9ptnk1HZwkELO5DxQnsb7xDE7mPkglX-tqUTo',
  'ei79ZHnMDX7VE38UHdg26eBScsCsBZTXASkXp4MZBlY',
  '_Ke2_J73D9VKXtmGkYk9mtpidNF-y0NJPSORQ3k1NWY',
  'gLGzdztXAM53ox1RPPmLbu9PIx37NRmUlVGH9kUbD5I',
  'sz9No86vHgcjRWg6a4qg97iOaLlJJVmaUCT4Lx7EuJQ',
  'wO3E_MZfHJuOpgc97Wew85g-DM5F1WVqC4RZezDPfvI',
  'DTbXrDrx8AXbrRrpxWoj-w4BfOQJfo4WdiYKRGp52KQ',
  'yYgBwTemEFuRpebClLJmfg6d33KNSnw_M8nR-yUhDlA',
  'FQueoWcLkxQohFn_A7klyc_LE0QhDb3pCSrDHTF5cI4',
  'qEQSO0P2N5lVXEW7y8Co9O3ZUpAgnODTZkAILHurLOg',
  'QoZ57RzYYIxIJTR-UXiyeo6TOGAJP29EpJ3WU8Zlf0o',
  'KaPfkq9Li09v16nWrhKvg2NEZagsuTPAz2_D6QjWNzk',
  'NGsHOWvfP-FEIab-uS3tRt6RAJTw8-hIcrdKluY39XM',
  'EzvFb9l8BlA53WF-tUwsRP5Z5xBBWkdZ47qaPUAqXOM',
])

export function workerInstructions(bot, templates) {
  const slot = bot.name.match(/(?:^| )(Build|Scout) [0-9]+$/)?.[1].toLowerCase()
  if (!slot || !bot.instructions) return bot.instructions
  const managed = [templates.build, templates.scout].some(t => t.instructions === bot.instructions)
  if (managed || oldWorkers.has(createHash('sha256').update(bot.instructions).digest('base64url'))) {
    return templates[slot].instructions
  }
  return bot.instructions
}

export function expertQuota(bot) {
  return bot?.name === 'Expert' && bot.blocked?.code === 'QUOTA' && bot.blocked.status === 402
}

export function roomNotice(notice, expert) {
  return expertQuota(expert)
    ? notice + ' 配置时 Expert 暂不可用（HTTP 402）。'
    : notice
}

export function compile(models = load('models.json')) {
  const skills = Object.entries(labels).map(([group, label]) => {
    const lines = group === 'examples'
      ? Object.entries(examples).map(([id, x]) => id + ' ' + x.label + ' — ' + x.when + ' ' + x.steps)
      : Object.keys(rules).filter(key => rules[key].group === group).map(line)
    return { name: 'pstack-' + group, kind: 'skill', description: marker + ' ' + label,
      content: ['按需选用相关条目。遵守当前任务范围和权限。', ...lines].join('\n') }
  })
  for (const [name, { when, steps }] of Object.entries(load('methods.json'))) {
    const skill = { name, kind: 'skill', description: marker + ' ' + when, content: steps.join('\n') }
    skills.push(skill)
  }
  const pack = { name: 'pstack-dev', kind: 'pack', description: marker + ' 可选的开发、验证和群记忆方法', items: skills.map(s => s.name) }
  const templates = Object.fromEntries(Object.entries(roles).map(([slot, role]) => {
    const route = models[slot]
    if (!route?.model || (slot !== 'expert' && !route.effort)) throw Error('Missing model slot ' + slot)
    const instructions = marker + '\n擅长' + role.ability
    return [slot, { role: role.role, model: route.model, ...(route.effort ? {effort: route.effort} : {}), agentPreset: role.preset, permission: 'workspace-write', instructions }]
  }))
  const active = Object.entries(roles).filter(([slot]) => slot !== 'expert' || models.expert.enabled !== false)
  const bots = active.flatMap(([slot, role]) => role.names.map(name => ({ name, ...templates[slot] })))
  const notice = [marker, ...active.map(([slot, role]) =>
    (role.names[0] ?? 'Build') + ' · ' + models[slot].model + ' · ' + role.ability
  )].join('\n')
  return { bots, skills, pack, notice, templates, optional: roles.expert.names }
}
