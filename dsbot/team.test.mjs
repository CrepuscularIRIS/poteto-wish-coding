import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, includesCore, projectName, managedWorkers, readyBuilds, workerInstructions, workerSettings, packChanges, expertQuota, roomNotice } from './team.mjs'

const json = name => JSON.parse(readFileSync(new URL(name, import.meta.url)))
const { bots, skills, templates, pack, notice } = compile()

test('personal instructions describe capabilities only, including future workers', () => {
  assert.deepEqual(bots.map(b => b.name), ['Lead', 'Plan', 'Scout', 'Expert', 'Verify'])
  for (const b of [...bots, ...Object.values(templates)]) {
    assert.equal(b.agentPreset, 'ptc')
    assert.equal(b.permission, 'workspace-write')
    assert.match(b.instructions, /^\[DS Bot Dev\]\n擅长[^\n]+$/)
    assert.ok(b.instructions.length < 100)
    assert.doesNotMatch(b.instructions, /group_task|delegate_work|skill|pstack|必须|先调用|交付时|新员工/)
  }
})

test('routing can change without touching instructions or catalog', () => {
  const routes = json('models.json')
  routes.build.model = 'other/engine'
  const next = compile(routes)
  assert.deepEqual(next.skills, skills)
  assert.deepEqual(next.bots, bots)
  assert.notEqual(next.notice, notice)
  assert.match(next.notice, /other\/engine/)
  assert.equal(next.templates.build.instructions, templates.build.instructions)
  delete routes.plan
  assert.throws(() => compile(routes), /Missing model slot plan/)
})

test('catalog covers each source rule and scenario exactly once', () => {
  const { rules } = json('./catalog/pstack.json')
  const examples = json('./catalog/poteto.json')
  const keys = skills.filter(s => s.name.startsWith('pstack-')).flatMap(s => s.content.split('\n').slice(1).map(l => l.split(' ')[0]))
  assert.deepEqual(keys.sort(), [...Object.keys(rules), ...Object.keys(examples)].sort())
  assert.doesNotMatch(JSON.stringify([bots.map(b => b.instructions), skills]), /litellm|glm-5|deepseek|k3\.1|codex|desktop|agentteams|tauri/i)
})

test('group notice maps current models to capabilities without a mandatory workflow', () => {
  for (const { model } of Object.values(json('models.json'))) assert.ok(notice.includes(model))
  assert.match(notice, /Lead.*Scout.*Verify.*文本/s)
  assert.match(notice, /Plan.*长程/)
  assert.match(notice, /Build.*实现/)
  assert.match(notice, /Expert.*视觉/)
  assert.doesNotMatch(notice, /工具|验收一次|group_|skill|先派|必须|同轮/)
  assert.deepEqual(pack.items, skills.map(s => s.name))
})

test('group directory determines the name and new members survive reconciliation', () => {
  assert.equal(projectName('/home/developer/Example'), 'Example')
  const group = { members: ['lead', 'verify', 'build1', 'build2'] }
  assert.ok(includesCore(group, ['lead', 'verify']))
  assert.ok(!includesCore(group, ['lead', 'unknown']))
  assert.ok(!includesCore(group, ['lead', undefined]))
})

test('expert is independently switchable without overriding effort', () => {
  const routes = json('models.json')
  routes.expert.enabled = true
  const team = compile(routes)
  const expert = team.bots.find(b => b.name === 'Expert')
  assert.equal(expert.model, routes.expert.model)
  assert.ok(!('effort' in expert))
  assert.match(expert.instructions, /视觉/)
  assert.doesNotMatch(team.bots[0].instructions, /Expert 已停用/)
})

test('all templates use PTC, including workers created later and the optional expert', () => {
  for (const role of Object.values(templates)) assert.equal(role.agentPreset, 'ptc')
})

test('migrate only managed workers created by the team lead', () => {
  const worker = { id: 'b', createdBy: 'lead', instructions: templates.build.instructions }
  const roster = [worker, { ...worker, id: 'unrelated', instructions: 'manual' },
    { ...worker, id: 'other', createdBy: 'someone' }, { ...worker, id: 'private', private: true }]
  assert.deepEqual(managedWorkers(roster, 'lead'), [worker])
})

test('one native always pack replaces only our old catalog and stays idempotent', () => {
  const old = { packs: [...pack.items, 'another-pack'], capabilities: ['local-tool'] }
  const changes = packChanges(old, pack)
  assert.deepEqual(changes[0], { name: pack.name, attached: true, mode: 'always' })
  assert.deepEqual(changes.slice(1), pack.items.map(name => ({ name, attached: false })))
  assert.deepEqual(packChanges({ packs: [pack.name] }, pack), [changes[0]])
  assert.deepEqual(packChanges({ capabilities: [pack.name], packs: ['other'] }, pack), [])
  for (const s of skills) assert.match(s.description, /时/)
})

test('a managed Scout with Build instructions gets its own capability description', () => {
  const b = { name: 'Other Scout 2', role: templates.scout.role, instructions: templates.build.instructions }
  assert.equal(workerInstructions(b, templates), templates.scout.instructions)
  assert.equal(workerInstructions({ ...b, name: 'Other Build 1', role: 'Build' }, templates), templates.build.instructions)
  assert.equal(workerInstructions({ ...b, instructions: '[DS Bot Dev] custom' }, templates), '[DS Bot Dev] custom')
})

test('pstack remains available without preloading any role rules', () => {
  const {rules} = json('./catalog/pstack.json')
  for (const { instructions } of Object.values(templates)) {
    assert.ok(!Object.values(rules).some(rule => instructions.includes(rule.prompt)))
  }
  assert.ok(pack.items.includes('pstack-skills'))
})

test('team kit is discoverable by task without adding shipping or test bypasses', () => {
  const catalog = Object.fromEntries(skills.map(s => [s.name, s]))
  assert.equal(new Set(pack.items).size, 11)
  assert.match(catalog['team-kit-verify'].content, /基线.*INCONCLUSIVE/s)
  assert.match(catalog['team-kit-checks'].content, /首个.*重跑/s)
  assert.match(catalog['team-kit-review'].content, /授权.*推送/s)
  assert.doesNotMatch(JSON.stringify(skills), /\/add-plugin|git push|gh pr create/)
})

test('learning uses explicit group scope and avoids global writes', () => {
  const learning = skills.find(s => s.name === 'continual-learning')
  assert.match(learning.content, /bot_recall.*bot_remember/s)
  assert.match(learning.content, /scope="group"/)
  assert.match(learning.content, /不自动改写 AGENTS.md/)
  assert.doesNotMatch(learning.content, /scope="(team|own)"|\.cursor\//)
})

test('one general Expert, triggered by task difficulty rather than every delivery', () => {
  const expert = bots.filter(b => b.name === 'Expert')
  assert.equal(expert.length, 1)
  assert.equal(expert[0].model, json('models.json').expert.model)
  assert.match(expert[0].instructions, /方案.*视觉/)
  assert.match(notice, /Expert/)
  const routes = json('models.json')
  routes.expert.enabled = false
  const disabled = compile(routes)
  assert.equal(disabled.bots.some(b => b.name === 'Expert'), false)
  assert.doesNotMatch(disabled.notice, /Expert|MiniMax/)
})

test('only an Expert payment block allows degraded service and a scoped routing notice', () => {
  const blocked = { name: 'Expert', blocked: { code: 'QUOTA', status: 402 } }
  assert.equal(expertQuota(blocked), true)
  assert.equal(expertQuota({ ...blocked, name: 'Lead' }), false)
  assert.equal(expertQuota({ name: 'Expert', blocked: { code: 'AUTH', status: 401 } }), false)
  assert.equal(expertQuota({ name: 'Expert' }), false)
  assert.match(roomNotice(notice, blocked), /Expert.*402/s)
  assert.doesNotMatch(roomNotice(notice, blocked), /额度不足|余额不足/)
  assert.equal(roomNotice(notice, undefined), notice)
  assert.equal(roomNotice(notice, { name: 'Expert' }), notice)
})

test('optional design and review skills stay independent', () => {
  assert.doesNotMatch(skills.find(s => s.name === 'dyl-mode').description, /先读|入口|必须/)
  const body = name => skills.find(s => s.name === name).content
  assert.match(body('dyl-mode'), /先质疑.*删.*优化.*加速.*自动化/)
  assert.match(body('team-kit-checks'), /根因.*重试/)
  assert.match(body('team-kit-verify'), /同一窗口.*串行/)
  assert.match(body('team-kit-review'), /本轮.*合并/)
  assert.equal(pack.items.length, 11)
})

test('worker reconciliation inherits missing permission without relaxing an explicit restriction', () => {
  const worker = { name: 'Other Scout 2', agentPreset: 'standard', instructions: templates.scout.instructions }
  assert.deepEqual(workerSettings(worker, templates), {
    agentPreset: 'ptc', permission: 'workspace-write', instructions: templates.scout.instructions
  })
  assert.equal(workerSettings({ ...worker, permission: 'read-only' }, templates).permission, 'read-only')
})

test('selecting an optional method does not prescribe team administration', () => {
  const design = skills.find(s => s.name === 'dyl-mode')
  assert.match(design.content, /假设/)
  assert.doesNotMatch(design.content, /group_task|delegate_work|group_goal|先派|按需扩编|team-kit|bot_recall/)
  assert.ok(pack.items.includes('continual-learning'))
  assert.equal(templates.lead.model, templates.scout.model)
  assert.notEqual(templates.lead.model, templates.build.model)
})

test('preserve custom instructions, even when appended to a managed template', () => {
  const bot = {name:'Build 1', instructions:templates.scout.instructions}
  assert.equal(workerInstructions(bot, templates), templates.build.instructions)
  const custom = bot.instructions + '\nCustom'
  assert.equal(workerInstructions({...bot,instructions:custom}, templates),custom)
})

const lane = { name: 'Build 1', id:'b1', ...templates.build, createdBy:'lead' }
const home = { name:'One', members:['lead','b1'] }
const other = { name:'Two', members:['lead'] }
function reserve(people, rooms=[home,other]) {
  return readyBuilds('One', rooms, managedWorkers(people,'lead'), people, templates.build)
}

test('ready pair reuses a bare Build in the selected room and stays idempotent', () => {
  assert.deepEqual(reserve([lane]).map(x=>x.name),['Build 1','One Build 2'])
  const second = { ...templates.build, name:'One Build 2', id:'b2' }
  const saved = [lane,second]
  for (const members of [home.members, [...home.members,'b2']]) {
    const plan = reserve(saved, [{...home,members},other])
    assert.deepEqual(plan.map(x=>x.id),['b1','b2'])
  }
  const pair = reserve([], [other])
  assert.deepEqual(pair.map(x=>x.name),['One Build 1','One Build 2'])
})

test('never borrow Builds across rooms or treat a restricted Bot as a free writer', () => {
  const elsewhere = {...other,members:['lead','b1']}
  for (const rooms of [[other,elsewhere],[home,elsewhere]]) {
    assert.ok(reserve([lane], rooms).every(x=>!x.id))
  }
  for (const diff of [{private:true},{permission:'read-only'},{blocked:{code:'QUOTA'}},
    {model:'wrong'},{extraDirs:['outside']},{workDir:'/tmp'},{createdBy:'other'}]) {
    assert.ok(reserve([{...lane,...diff}]).every(x=>!x.id))
  }
  const occupied = {...lane,name:'One Build 1'}
  assert.throws(()=>reserve([occupied],[elsewhere]),/unavailable/)
  assert.throws(()=>reserve([{...occupied,instructions:'unmanaged'}]),/unavailable/)
  assert.throws(()=>readyBuilds('x'.repeat(40),[],[],[],templates.build),/too long/)
})
