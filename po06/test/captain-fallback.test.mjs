import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installWishTeams} from '../lib/wish-ptc.js'
import {teamId} from '../lib/wish-teams.js'

function fixture(t,enabled=true){
 const cwd=mkdtempSync(join(tmpdir(),'captain-integration-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const goal={id:'g',revision:1,phase:'active'}
 const session={id:'captain',header:{cwd,agentPreset:'wish-teams'},snapshotEvents:()=>[{type:'goal/change',data:{goal}}]}
 const team={id:teamId(session),captainSessionId:session.id,members:[],tasks:[{id:'t1',status:'failed',output:'Write denied'}]}
 const dir=join(cwd,'.agent-teams',team.id)
 mkdirSync(dir,{recursive:true})
 const persist=()=>writeFileSync(join(dir,'team.json'),JSON.stringify(team))
 persist()
 let guard,context,allow,mode='danger-full-access'
 const on={}
 const agent={session,model:{current(){},select(){}},ctx:{get:()=>({resolve:()=>({mode})}),tools:{
  view:()=>({restrictableNames:new Set(['read','edit','write','bash','grep','glob','agent_teams_status','subagent'])}),
  restrict(filter){allow=filter.allow;return ()=>{allow=[]}}
 }}}
 const scope={agents:new Map([[session.id,agent]]),on(name,cb){on[name]=cb},
  tools:{register(){},guard(fn){guard=fn}},systemPrompt:{context(c){context=c.text}}}
 installWishTeams({inject(deps,cb){if(deps.includes('tools'))cb(scope)}},{config:{captainFallback:enabled},home:cwd})
 on['agent/created']({agent})
 return {team,goal,persist,agent,tools:()=>allow,prompt:()=>context({agent}),call:(name,args={})=>guard({agent,name,arguments:name==='bash'?{command:'npm run build',...args}:args}),
  async mode(value){mode=value;on['session/event'](session,{type:'sandbox/mode',data:{mode:value}});await Promise.resolve()}}
}
test('captain takes ownership only after a real handoff and never for a paused team',t=>{
 const f=fixture(t)
 for(const name of ['read','edit','write','bash']){assert.ok(f.tools().includes(name));assert.equal(f.call(name),undefined)}
 assert.ok(!f.tools().includes('subagent'))
 assert.match(f.prompt(),/take over/i)
 assert.doesNotMatch(f.prompt(),/Do not implement or inspect files/)
 f.team.tasks[0].output='test assertion failed';f.persist()
 f.goal.phase='blocked'
 assert.ok(f.call('bash'))
 f.goal.phase='active'
 f.team.tasks[0]={id:'t1',status:'completed',output:'ok'};f.persist()
 assert.ok(f.call('bash'))
 f.team.tasks[0].output='CAPTAIN_HANDOFF: host build exceeded memory';f.persist()
 assert.equal(f.call('bash'),undefined)
 f.team.members.push({status:'working'});f.persist()
 assert.ok(f.call('edit'))
 f.team.members=[];f.team.halted=true;f.persist()
 assert.ok(f.call('bash'))
 f.team.halted=false;f.persist();f.goal.phase='paused'
 assert.ok(f.call('write'))
})
test('captain permissions follow live sandbox changes and opt-out',async t=>{
 const f=fixture(t)
 for(const mode of ['workspace-write','read-only','danger-full-access']){
  await f.mode(mode)
  assert.equal(f.tools().includes('bash'),mode==='danger-full-access')
  assert.equal(f.call('edit')===undefined,mode==='danger-full-access')
 }
 const off=fixture(t,false)
 assert.ok(!off.tools().includes('bash'));assert.ok(off.call('bash'))
 assert.ok(f.call('bash',{sandbox_permissions:'require_escalated'}))
 f.agent.session.header.parentSession='other'
 assert.ok(!f.prompt().includes('take over'))
 assert.ok(!f.tools().includes('subagent'))
})
test('DSH shell policy covers recovery, ordinary sessions, OPS and worker tools before any execution',t=>{
 const f=fixture(t)
 const blocked=['rm file','/usr/bin/rm -rf /tmp/example','sudo -n /sbin/reboot','shutdown -r now',
  'true && systemctl --user restart foo.service','sudo service nginx restart','npm restart',
  'bash -lc "cd /tmp && rm x"','echo x | xargs -n1 rm','find src -delete',"r''m a",
  'pkill -f electron','kill -9 1000','poweroff','./scripts/restart_backend.sh','git reset --hard',
  'python -c "import os; os.unlink(path)"','node -e "fs.rmSync(p)"','Restart-Computer']
 for(const command of blocked)assert.match(f.call('bash',{command})||'',/DSH safety/,command)
 for(const command of ['npm run build','git status --short','systemctl --user status app','ls -l','node --test','cat src/main.jsx'])
  assert.equal(f.call('bash',{command}),undefined,command)
 f.agent.session.header.agentPreset='standard'
 for(const tool of ['ops_bash','shell','bash_persistent','pwsh','bash','wish_exec','wish_test']){
  assert.match(f.call(tool,{command:'rm a'})||'',/DSH safety/,tool)
  assert.equal(f.call(tool,{command:'git status'}),undefined)
 }
 assert.match(f.call('ops_bash',{script_path:'some-script.sh'})||'',/DSH safety/)
 assert.match(f.call('bash',{command:'npm run build',workdir:'does-not-exist'})||'',/DSH safety/)
 assert.equal(f.call('read',{file_path:'restart.md'}),undefined)
})
