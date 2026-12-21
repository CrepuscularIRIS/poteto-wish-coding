import assert from 'node:assert/strict'
import { test } from 'node:test'
import { realpathSync, statSync } from 'node:fs'
import { buildJoins } from './build-joins.mjs'

const dir = realpathSync('.')
const {dev, ino} = statSync(dir)
function setup() {
  const room = { id:'r', name:'Example', admin:'lead', mode:'admin', permission:'workspace-write',
    workDir:dir, members:['lead'], sessions:{lead:'s'} }
  const grant = { id:room.id, dir, dev, ino, admin:room.admin, model:'provider/build' }
  const lead = {id:'lead', permission:'workspace-write'}
  const rt = { sessionFolder:s=>s.header.cwd, ctx:{get:()=>({resolve:()=>({mode:'workspace-write'})})},
    state:{rooms:{r:room}}, isMain:id=>id==='lead', botOf:()=>lead,
    groupOwners:new Map([['s',{botId:'lead',roomId:'r'}]]) }
  const exec = {agent:{id:'s',session:{header:{cwd:dir}}}}
  const bot = {id:'w', name:'Build 1', createdBy:'lead', model:grant.model, agentPreset:'ptc',
    instructions:'[DS Bot Dev]\nBuild', capabilities:[]}
  const args = {group:'Example',add_members:[bot.name]}
  const joins = buildJoins(rt,[grant])
  const check = () => joins.claim(exec, args, room, [bot])
  return { room, grant, lead, rt, exec, bot, args, joins, check }
}

test('only new Builds created by this project lead can join once', async () => {
  const {exec,bot,args,room,joins,check}=setup()
  assert.equal(check(),false)
  await joins.created(exec,bot)
  assert.equal(check(),true)
  assert.equal(check(),false)
  const batch = [2,3].map(i=>({...bot,id:'b'+i,name:'Example Build '+i}))
  for (const member of batch) await joins.created(exec,member)
  assert.equal(joins.claim(exec,{...args,add_members:batch.map(b=>b.name)},room,batch),true)
})

test('ordinary folder checks still apply outside a pure same-project addition', async () => {
  for(const change of [
    x=>x.rt.ctx.get=()=>undefined, x=>x.args.work_dir=dir, x=>x.args.extra_dirs=[], x=>x.args.admin='lead',
    x=>x.args.remove_members=['x'], x=>x.args.notice='hi', x=>x.room.extraDirs=[dir],
    x=>x.grant.ino++, x=>x.grant.dev++, x=>x.grant.dir='/other', x=>x.room.workDir='/other',
    x=>x.exec.agent.session.header.cwd='/other', x=>x.exec.agent.id='other',
    x=>x.room.admin='other', x=>x.room.sessions.lead='archived', x=>x.room.permission='danger-full-access',
    x=>x.lead.permission='read-only', x=>x.bot.permission='danger-full-access', x=>x.bot.private=true,
    x=>x.bot.model='different', x=>x.bot.workDir=dir, x=>x.bot.extraDirs=[dir],
    x=>x.bot.createdBy='other', x=>x.bot.capabilities=['other'], x=>x.bot.agentPreset='standard',
    x=>x.rt.state.rooms.other={members:['w']}, x=>x.exec.signal={aborted:true}
  ]) {
    const f=setup()
    await f.joins.created(f.exec,f.bot)
    change(f)
    assert.equal(f.check(),false,String(change))
  }
})

test('fresh project Builds inherit only the managed skill pack via Lead', async () => {
  const {rt,exec,joins,bot}=setup()
  const calls=[]
  rt.changeCapabilityAttachment=async (...args)=>calls.push(args)
  const items={'pstack-dev':{kind:'pack',items:['dyl-mode']},'dyl-mode':{kind:'skill'}}
  rt.state.capabilities={items}
  await joins.created(exec,bot)
  assert.deepEqual(calls,[['attach',{bot:'w',name:'pstack-dev',mode:'always'},'lead']])
  items['dyl-mode'].kind='mcp'
  await joins.created(exec,{...bot,id:'other'})
  assert.equal(calls.length,1)
})
