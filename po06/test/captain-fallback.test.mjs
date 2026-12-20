import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {installWishTeams} from '../lib/wish-ptc.js'
import {teamId,teamArguments} from '../lib/wish-teams.js'

function fixture(t,enabled=true,runtime){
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
 installWishTeams({inject(deps,cb){if(deps.includes('tools'))cb(scope)
  if(runtime&&deps.includes('ptcRuntime'))cb({ptcRuntime:runtime,effect:install=>t.after(install())})
 }},{config:{captainFallback:enabled},home:cwd})
 on['agent/created']({agent})
 return {team,goal,persist,agent,tools:()=>allow,prompt:()=>context({agent}),call:(name,args={})=>guard({agent,name,arguments:name==='bash'?{command:'npm run build',...args}:args}),
  async mode(value){mode=value;on['session/event'](session,{type:'sandbox/mode',data:{mode:value}});await Promise.resolve()}}
}
test('only the Wish captain gets read-only PTC with scoped nested operations',t=>{
 const resolve=req=>req,runtime={resolve,sandboxMode:'workspace-write'}
 const f=fixture(t,true,runtime)
 t.after(()=>assert.equal(runtime.resolve,resolve))
 const req={stateOwner:f.agent,sandboxPolicy:{mode:'danger-full-access',workspaceRoot:'/demo'}}
 const confined=runtime.resolve(req)
 assert.equal(confined.sandboxPolicy.mode,'read-only')
 assert.equal(confined.sandboxPolicy.workspaceRoot,'/demo')
 assert.equal(confined.stateOwner,undefined)
 assert.equal(req.sandboxPolicy.mode,'danger-full-access')
 assert.equal(f.call('run_code',{code:'return tools.agent_teams_status({})'}),undefined)
 assert.ok(f.call('run_code',{code:'return 1',sandbox_permissions:'danger-full-access'}))
 assert.ok(f.call('run_code',{code:'await import("node:fs")'}))
 assert.equal(f.call('run_code',{code:'return tools.create_goal({objective:"Improve CSV import process"})'}),undefined)
 f.team.tasks[0].status='in_progress';f.persist()
 assert.ok(f.call('bash'))
 assert.ok(f.call('update_goal',{action:'complete'}))
 f.agent.session.header.agentPreset='ptc'
 assert.equal(runtime.resolve(req),req)
 assert.ok(fixture(t).call('run_code',{code:'return 1'}))
})
test('a plan edited through a PTC batch requires new confirmation',t=>{
 const f=fixture(t)
 f.team.phase='staged';f.persist()
 const events=f.agent.session.snapshotEvents()
 f.agent.session.snapshotEvents=()=>events
 const add=(type,data)=>events.push({seq:events.length+1,type,data})
 const plan=()=>add('tool/ptc-dispatch-start',{name:'agent_teams_edit_plan'})
 plan()
 add('user/message',{source:{kind:'user'},content:[{type:'text',text:'go ahead'}]})
 assert.equal(f.call('agent_teams_approve',{confirmation:'go ahead'}),undefined)
 plan()
 assert.match(f.call('agent_teams_approve',{confirmation:'go ahead'}),/new user approval/)
})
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

test('workers inherit a live full-access captain, run on the host and keep isolated checks',async t=>{
 const {spawnSync}=await import('node:child_process')
 const f=fixture(t)
 const captain=f.agent,cwd=captain.session.header.cwd
 const apps=new Map([[captain.session.id,captain]])
 const tools=new Map(),events=[]
 let created,guard,context,executions=0
 const scope={agents:apps,on(n,cb){if(n==='agent/created')created=cb},systemPrompt:{context(c){context=c.text}},
  tools:{register(d){tools.set(d.name,d)},guard(fn){guard=fn},execute({calls:[c],agent}){
   const args=JSON.parse(c.arguments)
   assert.equal(guard({agent,name:c.name,callId:c.id,arguments:args}),undefined)
   executions++
   if(args.description==='Isolated team check'){
    assert.match(args.command,/\/usr\/bin\/bwrap/)
    return {results:[{result:{content:[{text:c.id+':0'}]}}]}
   }
   assert.doesNotMatch(args.command,/bwrap|memory\.max/)
   const result=spawnSync('/bin/bash',['-c',args.command],{cwd,encoding:'utf8',timeout:5000})
   return {results:[{result:{isError:result.status!==0,content:[{text:result.stdout}]}}]}
  }}}
 installWishTeams({inject(deps,cb){if(deps.includes('tools'))cb(scope)}},{config:{workerAccess:'inherit'},home:cwd})
 mkdirSync(join(cwd,'src'))
 function child(name,mode='danger-full-access'){
  const id='worker-'+name
  const session={id,header:{origin:'subagent',cwd,parentSession:captain.session.id},
   snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+f.team.id+':'+name}}],
   append(type,data){if(type==='sandbox/mode')mode=data.mode;events.push({type,data})}}
  const agent={session,model:{current(){}},ctx:{get:()=>({resolve:()=>({mode})})}}
  apps.set(id,agent)
  created({agent})
  return {agent,mode:()=>mode}
 }
 const worker=child('build'),agent=worker.agent
 assert.equal(worker.mode(),'danger-full-access')
 for(const name of ['develop','planner','investigate','scout','verify','recover','relief'])assert.equal(child(name).mode(),'danger-full-access',name)
 assert.equal(child('rea').mode(),'read-only')
 assert.equal(child('develop2','workspace-write').mode(),'workspace-write')
 assert.equal(child('build2','read-only').mode(),'read-only')
 f.team.members=[{name:'build',id:agent.session.id,model:'glm-5.4[1m]',provider:'litellm',writeRoot:'src'}]
 const task={id:'t1',assignee:'build',status:'in_progress',attemptId:'one',inScope:['src/']}
 f.team.tasks=[task];f.persist()
 const run=command=>tools.get('wish_exec').execute({command},{agent})
 assert.match(context({agent}),/Full Access/)
 const ok=await run("printf '%s' \"$PWD\"")
 assert.equal(ok.state,'ready')
 assert.equal(ok.text.trim(),cwd)
 assert.equal((await run('exit 7')).state,'failed')
 assert.match(guard({agent,name:'wish_exec',arguments:{command:'rm x'}}),/DSH safety/)
 assert.match(guard({agent,name:'wish_exec',arguments:{command:'reboot'}}),/DSH safety/)
 assert.ok(guard({agent,name:'bash',arguments:{command:'pwd'}}))
 assert.ok(guard({agent,name:'edit',arguments:{file_path:'peer/file'}}))
 const verify=command=>tools.get('wish_test').execute({command},{agent})
 const update={attempt_id:'one',task_id:'t1',status:'completed',output:'checked'}
 const finish=()=>guard({agent,name:'agent_teams_update_task',arguments:update})
 const hostPath=await verify('pwd; git -C '+cwd+'/src rev-parse HEAD')
 assert.equal(hostPath.state,'rejected')
 assert.match(hostPath.text,/\/project/)
 const gitRoot=await verify('ls /project | head -20; git -C /project rev-parse --show-toplevel 2>&1 | head -2')
 assert.equal(gitRoot.state,'rejected')
 assert.match(gitRoot.text,/Git/)
 assert.equal(executions,2)
 assert.match(finish(),/wish_test/)
 assert.equal((await verify('node --test')).state,'ready')
 assert.equal(finish(),undefined)
 const withNote={...update,evidence_note:'separate observation'}
 assert.deepEqual(teamArguments(agent.session,'agent_teams_update_task',withNote),{...update,output:'checked\nseparate observation'})
 assert.equal(teamArguments(agent.session,'agent_teams_update_task',{...withNote,attempt_id:'old'}).evidence_note,withNote.evidence_note)
 task.status='completed';f.persist()
 assert.equal(teamArguments(agent.session,'agent_teams_update_task',withNote).evidence_note,withNote.evidence_note)
 task.status='in_progress';f.persist()
 f.team.halted=true;f.persist()
 assert.ok((await run('pwd')).error)
 f.team.halted=false;f.persist()
 await f.mode('workspace-write')
 assert.ok((await run('pwd')).error)
 assert.equal(child('build3').mode(),'workspace-write')
 assert.equal(executions,3)
})

test('command diagnostics keep genuine failures and never reinterpret pipeline errors as success',async()=>{
 const {testOutcome,checkLocationProblem}=await import('../lib/wish-scope.js')
 for(const [code,command,hint] of [[1,'grep text file',/no match/],[141,'find . | head',/SIGPIPE/],[128,'git status',/repository/]]){
  const result=testOutcome({isError:true,content:[{text:'partial output\nnonce:'+code+'\n'}]},'nonce',command,'workspace')
  assert.equal(result.state,'failed')
  assert.equal(result.exitCode,code)
  assert.match(result.recovery,hint)
  assert.doesNotMatch(result.text,/restricted test/)
 }
 assert.equal(checkLocationProblem('/home/me/app','git -C /project/src rev-parse HEAD'),undefined)
 assert.equal(checkLocationProblem('/home/me/app','node --test fixtures/git.test.js'),undefined)
 assert.equal(checkLocationProblem('/home/me/app','grep /home/me/app2/ README'),undefined)
 assert.equal(checkLocationProblem('/home/me/app','printf "%s" /home/me/app/inside'),undefined)
 assert.match(checkLocationProblem('/home/me/app','cd "/home/me/app/src" && npm test'),/project/)
})
