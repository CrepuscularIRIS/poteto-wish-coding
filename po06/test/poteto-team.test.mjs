import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync,symlinkSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {rolePrompt,taskFocus} from '../lib/poteto.js'
import {saveAsset} from '../lib/wish-ptc.js'
import {teamSession,captainTools,memberTools,teamArguments,validateTeam} from '../lib/wish-teams.js'
test('Poteto prompts are specific to role and keep acceptance out of the worker',()=>{
 assert.match(rolePrompt('scout'),/top professional/)
 assert.doesNotMatch(rolePrompt('scout'),/ops_glob|ops_grep|ops_inspect_local_file/)
 assert.match(rolePrompt('build'),/reproduce the bug before touching the code/i)
 assert.match(rolePrompt('recover'),/Test it before the next fix/)
 assert.doesNotMatch(rolePrompt('scout'),/before the next fix/)
})
test('Poteto source index keeps 22 entries and both supplements, selected by task',async()=>{
 const {readFileSync}=await import('node:fs')
 const catalog=JSON.parse(readFileSync(new URL('../lib/poteto.json',import.meta.url)))
 assert.deepEqual(Object.keys(catalog).sort(),[...Array.from({length:22},(_,i)=>String(i+1)),'13+','16+'].sort())
 for(const item of Object.values(catalog)){
  assert.ok(item.source.startsWith('https://'))
  assert.ok(rolePrompt(item.role,item.focus).includes(item.quote),item.quote)
 }
 assert.match(rolePrompt('router'),/Quiet mode/)
 assert.doesNotMatch(rolePrompt('router'),/ask_user_question|interview me|Ask one question at a time|ask about that one difference/)
 assert.ok(!captainTools.has('ask_user_question'))
 const preset=JSON.parse(readFileSync(new URL('../lib/wish-ptc-preset.json',import.meta.url)))
 assert.ok(!preset.plugins.some(p=>p.id==='tool-ask-user'))
 assert.doesNotMatch(rolePrompt('router'),/delete half|property test/)
 assert.doesNotMatch(rolePrompt('build','performance'),/delete half/)
 assert.doesNotMatch(rolePrompt('scout','github'),/copy this post/)
})

test('scoped tests run through host bash with a read-only project and fresh scratch space',async t=>{
 const {existsSync,writeFileSync}=await import('node:fs')
 if(process.platform!=='linux'||!existsSync('/usr/bin/bwrap'))return t.skip('Linux bubblewrap unavailable')
 const {spawnSync}=await import('node:child_process')
 const {testCommand}=await import('../lib/wish-scope.js')
 const h={home:mkdtempSync(join(tmpdir(),'wish-test-'))};t.after(()=>rmSync(h.home,{recursive:true,force:true}))
 if(!existsSync('/usr/bin/systemd-run')||!existsSync('/run/user/'+process.getuid()+'/systemd/private'))return t.skip('user manager unavailable')
 const run=(command,short=false)=>spawnSync('/usr/bin/systemd-run',['--user','--quiet','--collect','--scope','-p','MemoryMax=512M','-p','TasksMax=64','-p','MemorySwapMax=0','-p','CPUQuota=100%','-p','RuntimeMaxSec=10s','/bin/sh','-c',testCommand(h.home,command).replace('70s',short?'0.3s':'70s')],{encoding:'utf8',timeout:12000})
 writeFileSync(join(h.home,'sample'),'data')
 const test=run("cat sample && echo 'scratch' >/tmp/note && cat /tmp/note && ! touch /project/forbidden")
 if(/bwrap: .*namespace|bwrap: .*permitted/i.test(test.stderr))return t.skip('Host forbids unprivileged namespaces')
 assert.equal(test.status,0,test.stderr)
 assert.equal(test.stdout,'datascratch\n')
 assert.equal(existsSync(join(h.home,'forbidden')),false)
 writeFileSync(join(h.home,'.env.local'),'private')
 assert.equal(run('test ! -f /tmp/note && test ! -s .env.local').status,0)
 assert.notEqual(run('false | cat').status,0)
 assert.equal(run('sleep 3',true).status,124)
 const denied=spawnSync('/bin/sh',['-c',testCommand(h.home,'echo SHOULD_NOT_RUN').replace('{1..60}','{1..2}').replace('/sys/fs/cgroup','/nonexistent')],{encoding:'utf8'})
 assert.equal(denied.status,125)
 assert.equal(denied.stdout,'')
})

test('test proof requires a foreground receipt and rejects the original background job response',async()=>{
 const {testOutcome}=await import('../lib/wish-scope.js')
 const check=(text,isError=false)=>testOutcome({content:[{text}],isError},'receipt')
 assert.equal(check('ok\nreceipt:0\n').state,'ready')
 for(const out of ['','OK','other:0','receipt:124','receipt:137','receipt:143','receipt:125','receipt:0\n[exit code: 1]','[still running after 90000ms; moved to background job bash-123]']){
  assert.equal(check(out).state,'failed',out)
  assert.equal(check(out).observed,false,out)
 }
 assert.equal(check('receipt:0',true).state,'failed')
 assert.equal(check('AssertionError\nreceipt:1\n[exit code: 1]',true).observed,true)
})

test('modeling outputs are create-only, cannot escape or follow a linked asset folder',t=>{
 const home=mkdtempSync(join(tmpdir(),'wish-asset-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 const id='f'.repeat(32),asset={name:'model.obj',content:'v 0 0 0'}
 assert.equal(readFileSync(saveAsset(home,id,asset).path,'utf8'),asset.content)
 for(const name of ['model.obj','../escape.obj','x.py','x.html'])assert.throws(()=>saveAsset(home,id,{...asset,name}))
 const other='a'.repeat(32)
 symlinkSync(home,join(home,'wish-assets-'+other))
 assert.throws(()=>saveAsset(home,other,asset),/link/)
 assert.throws(()=>saveAsset(home,id,{name:'data.gltf',content:'{"asset":{"version":"2.0"},"buffers":[{"uri":"../local"}]}'}))
})
test('all 24 methods have operational steps and an actual activation path',()=>{
 const catalog=JSON.parse(readFileSync(new URL('../lib/poteto.json',import.meta.url)))
 for(const m of Object.values(catalog)){
  assert.ok(m.steps.length>70,m.label)
  const focus=taskFocus(m.role,{description:m.focus?'['+m.focus+'] sample':'ordinary work'})
  assert.ok(rolePrompt(m.role,focus).includes(m.steps),m.label)
 }
 assert.ok(taskFocus('build',{subject:'降低渲染延迟'}).includes('performance'))
 assert.ok(taskFocus('scout',{subject:'追溯设计原因'}).includes('background'))
 assert.doesNotMatch(rolePrompt('verify'),/delete half|prototype a few/)
 assert.doesNotMatch(rolePrompt('build'),/ban and delete|make this 100x/)
 assert.doesNotMatch(rolePrompt('router'),/wish_dispatch|wish_issue/)
})
test('both preset ids route through one team and the captain alone can expand it',()=>{
 for(const id of ['wish-teams','wish-ptc'])assert.ok(teamSession({header:{agentPreset:id}}))
 for(const tool of ['agent_teams_add_member','agent_teams_remove_member','agent_teams_edit_plan']){
  assert.ok(captainTools.has(tool))
  for(const role of ['build','develop','verify','scout','visual'])assert.ok(!memberTools(role).has(tool))
 }
 const session={header:{agentPreset:'wish-teams',cwd:tmpdir()},id:'root'}
 const add=(name,role)=>teamArguments(session,'agent_teams_add_member',{name,role,model:'k3.1-pro',tool_policy:'superuser'})
 const a=add('develop2','ui')
 assert.equal(a.model,'deepseek-v4.1-flash')
 assert.equal(a.tool_policy,undefined)
 assert.throws(()=>add('router','ui'))
 assert.throws(()=>teamArguments(session,'agent_teams_edit_plan',{operations:[{action:'update_member',member_name:'build',provider:'other'}]}))
 const b=add('build','core')
 const check=(...members)=>validateTeam(join(tmpdir(),'.agent-teams'),{id:'wish-'+'a'.repeat(24),members})
 check(a,b)
 assert.throws(()=>check(a,add('build','ui/core')))
 assert.throws(()=>check(a,{...b,model:'k3.1-pro'}))
 assert.throws(()=>check(add('model'),add('visual')))
 check({...a,status:'removed'},add('build','ui'))
})

test('a newly assigned member gets current instructions, never the previous task or an independent router',async t=>{
 const {installWishTeams}=await import('../lib/wish-ptc.js')
 const {teamId}=await import('../lib/wish-teams.js')
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const cwd=mkdtempSync(join(tmpdir(),'wish-host-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const root={id:'root',header:{agentPreset:'wish-teams',cwd},snapshotEvents:()=>[]}
 const id=teamId(root),folder=join(cwd,'.agent-teams',id)
 const child={id:'child',header:{origin:'subagent',parentSession:root.id,cwd},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+id+':develop'}}]}
 const state={id,captainSessionId:root.id,members:[{id:child.id,name:'develop',role:'ui',model:'deepseek-v4.1-flash',provider:'litellm'}],
   tasks:[{id:'t1',subject:'[prototype] UI',assignee:'develop',status:'in_progress',attemptId:'first'}]}
 mkdirSync(folder,{recursive:true})
 const save=()=>writeFileSync(join(folder,'team.json'),JSON.stringify(state))
 save()
 let guard,context
 const tools=new Map()
 const scope={agents:new Map([[root.id,{session:root}]]),on(){},systemPrompt:{context(x){context=x.text}},tools:{
  guard(fn){guard=fn},register(def){tools.set(def.name,def)}
 }}
 const app=installWishTeams({inject:(deps,cb)=>cb(scope)},{home:cwd})
 assert.ok(!tools.has('wish_dispatch')&&!tools.has('wish_issue'))
 const prompt=session=>context({agent:{session}})
 const blocked=(session,name,args={})=>guard({agent:{session},name,arguments:args})
 assert.equal(prompt({header:{agentPreset:'ptc'}}),'')
 assert.match(prompt(root),/agent_teams_add_member/)
 assert.match(prompt(child),/prototype a few options/)
 assert.equal(blocked(root,'agent_teams_edit_plan'),undefined)
 assert.match(blocked(root,'agent_teams_approve'),/No staged/)
 const ask=question=>blocked(root,'ask_user_question',{questions:[{question}],timeout:-1})
 assert.match(ask('是否批准按已展示的三阶段计划开始实施？'),/Quiet mode/)
 assert.match(ask('是否批准对外发布计划？'),/unauthorized/)
 const goal=phase=>({...root,snapshotEvents:()=>[{type:'goal/change',data:{goal:{id:'g',phase}}}]})
 for(const phase of ['active','blocked','paused'])assert.match(blocked(goal(phase),'agent_teams_delete'),/Keep this board/)
 assert.equal(blocked(goal('complete'),'agent_teams_delete'),undefined)
 assert.ok(blocked(root,'write'))
 assert.ok(blocked(child,'agent_teams_add_member'))
 assert.ok(blocked(child,'bash',{command:'true'}))
 assert.ok(blocked(child,'write',{file_path:'core/out.js'}))
 assert.equal(blocked(child,'write',{file_path:'ui/out.js'}),undefined)
 assert.ok(blocked({id:'session-wptc-build-retired'},'write'))
 const before=app.revision(root)
 state.tasks[0].status='completed'
 state.tasks.push({id:'t2',subject:'[migration] move UI',assignee:'develop',status:'claimed',attemptId:'second'})
 save()
 assert.notEqual(app.revision(root),before)
 assert.match(prompt(child),/break the migration/)
 assert.doesNotMatch(prompt(child),/prototype a few options/)
 assert.equal(app.panel(root.id)[0].topic,'[migration] move UI')
 assert.ok(app.closeProblem(root))
})

test('Wish owns the team menu on create, reopen and preset changes without enabling a second board',async()=>{
 const {installWishTeams}=await import('../lib/wish-ptc.js')
 const events=[],listeners={},calls=[]
 const s={id:'root',header:{agentPreset:'ptc'},snapshotEvents:()=>events}
 const agent={session:s}
 let enabled=true
 const scope={agents:new Map([[s.id,agent]]),agentTeams:{
  isEnabled:()=>enabled,setEnabled:async(a,v)=>{assert.equal(a,agent);enabled=v;calls.push(v)}
 },on:(key,fn)=>{listeners[key]=fn}}
 installWishTeams({inject:(deps,cb)=>{if(deps.includes('agentTeams'))cb(scope)}},{})
 const emit=async(type,data)=>{
  events.push({type,data})
  listeners['session/event'](s,events.at(-1))
  await new Promise(resolve=>setImmediate(resolve))
 }
 await listeners['agent/created']({agent})
 assert.deepEqual(calls,[])
 await emit('agent-preset/selected',{agentPreset:'wish-teams'})
 assert.equal(enabled,false)
 enabled=true
 await emit('team/mode',{enabled:true})
 assert.equal(enabled,false)
 await emit('agent-preset/selected',{agentPreset:'wish-ptc'})
 await emit('agent-preset/selected',{agentPreset:'standard'})
 assert.deepEqual(calls,[false,false,true])
 s.header.agentPreset='wish-ptc';events.length=0
 await listeners['agent/created']({agent})
 assert.equal(enabled,false)
 await listeners['agent/created']({agent})
 await emit('agent-preset/selected',{agentPreset:'ptc'})
 assert.deepEqual(calls,[false,false,true,false])
 assert.match(rolePrompt('router'),/without waiting for a team request/)
})

test('handoff and evidence guidance follows the active work, never a different owner',async t=>{
 const {teamPrompt}=await import('../lib/poteto.js')
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const cwd=mkdtempSync(join(tmpdir(),'wish-handoff-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const id='wish-'+'b'.repeat(24),dir=join(cwd,'.agent-teams',id)
 mkdirSync(dir,{recursive:true})
 const session={id:'w',header:{cwd,parentSession:'c'},snapshotEvents:()=>[
  {type:'subagent/descriptor',data:{label:'agent-teams:'+id+':build'}}]}
 const task={assignee:'build',status:'claimed',attempt:2,subject:'排查 CPU 性能，核对运行轨迹'}
 const save=()=>writeFileSync(join(dir,'team.json'),JSON.stringify({id,captainSessionId:'c',members:[{id:'w',name:'build',writeRoot:'src'}],tasks:[task]}))
 save()
 assert.match(teamPrompt(session),/last verified/)
 assert.match(teamPrompt(session),/baseline/i)
 assert.match(teamPrompt(session),/timeline/)
 assert.doesNotMatch(teamPrompt(session),/ban and delete/)
 task.assignee='build2'
 save()
 assert.doesNotMatch(teamPrompt(session),/timeline|100x faster|last verified handoff/)
 assert.match(rolePrompt('planner'),/state has one owner/)
 assert.match(rolePrompt('verify'),/counterexample/)
 assert.match(rolePrompt('router'),/Serialize shared writes/)
})

test('pstack routes a bounded selection, with explicit scope ahead of keywords',async()=>{
 const {selectMethods}=await import('../lib/poteto.js')
 const index=JSON.parse(readFileSync(new URL('../lib/pstack.json',import.meta.url)))
 const rules=Object.entries(index.rules)
 assert.equal(rules.length,90)
 assert.equal(rules.filter(([,r])=>r.path.startsWith('skills/')&&r.path.endsWith('/SKILL.md')).length,60)
 assert.equal(rules.filter(([,r])=>r.path.includes('/playbooks/')).length,22)
 for(const [id,r] of rules){
  assert.match(r.hash,/^[0-9a-f]{64}$/)
  for(const role of r.roles)assert.equal(selectMethods(role,'[p:'+id+']')[0],id)
 }
 assert.deepEqual(selectMethods('build',''),[])
 assert.deepEqual(selectMethods('verify','[p:opening-a-pr]'),[])
 assert.match(index.rules.shipping.prompt,/Do not publish/)
 assert.equal(selectMethods('build','修复登录闪退 [p:prototype]')[0],'prototype')
 assert.ok(selectMethods('planner','跨模块重构，长程分阶段规划').includes('multi-phase-plan'))
 assert.ok(selectMethods('investigate','分析性能轨迹和耗时').includes('trace-forensics'))
 assert.ok(selectMethods('rescue','挑战原方案，独立反证').includes('interrogate'))
 assert.ok(selectMethods('develop','修复登录闪退').includes('bug-fix'))
 assert.ok(selectMethods('build','基座设计，状态机，竞态，任务重试，迁移，回归，提速，运行时取证').length<=3)
 assert.ok(!selectMethods('router','解释代码').includes('shipping'))
})

test('M4 can own a narrow repair or critique a plan, never both or the full repo',async()=>{
 const {teamPlan,memberAccess}=await import('../lib/wish-teams.js')
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const cwd=mkdtempSync(join(tmpdir(),'wish-m4-'))
 try{
  const captain={id:'lead',header:{cwd,agentPreset:'wish-teams'},snapshotEvents:()=>[]}
  const make=(...members)=>teamPlan(captain,{plan:{members,tasks:[{id:'a',subject:'Repair',assignee:members[0].name}]}})
  const relief={name:'relief',writeRoot:'ui'},rescue={name:'rescue'}
  assert.throws(()=>make({name:'relief',role:'ui'}),/writeRoot/)
  assert.throws(()=>make({...relief,writeRoot:'.'}),/writeRoot/)
  assert.throws(()=>make(relief,rescue),/M4/)
  assert.throws(()=>make(relief,{name:'build',writeRoot:'ui/page'}),/disjoint/)
  assert.throws(()=>make({...rescue,writeRoot:'ui'}),/read-only/)
  assert.equal(make(rescue).plan.members[0].model,'MiniMax-M4')
  assert.equal(memberTools('rescue').has('edit'),false)
  assert.equal(memberTools('relief').has('wish_asset'),false)
  const {name:id,plan}=make(relief)
  assert.equal(plan.members[0].model,'MiniMax-M4')
  assert.equal(plan.members.at(-1).name,'verify')
  const dir=join(cwd,'.agent-teams',id)
  mkdirSync(dir,{recursive:true})
  plan.members[0].id='m'
  plan.tasks[0].status='in_progress'
  writeFileSync(join(dir,'team.json'),JSON.stringify({...plan,id,captainSessionId:'lead'}))
  const child={id:'m',header:{cwd,parentSession:'lead'},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+id+':relief'}}]}
  assert.ok(memberAccess(child,'write',{file_path:'ui/item.js'}))
  assert.ok(!memberAccess(child,'write',{file_path:'api/item.js'}))
  assert.ok(!memberAccess(child,'bash',{command:'echo bypass'}))
 }finally{rmSync(cwd,{recursive:true,force:true})}
})

test('only the current Wish preset is installed and saved sessions reuse it',async()=>{
 const {installWishTeams}=await import('../lib/wish-ptc.js')
 const ids=new Set(['ptc','minimal','standard']),effects=[],presets=new Map()
 const lookup=function(id){assert.equal(this,registry);assert.ok(ids.has(id));return id}
 const registry={register(p){ids.add(p.id);presets.set(p.id,p);return ()=>ids.delete(p.id)},
  list:async()=>[...ids].map(id=>({id})),resolve:lookup,acquireScope:lookup}
 installWishTeams({inject(deps,fn){
  if(deps.includes('agentPresets'))fn({agentPresets:registry,effect:gen=>effects.push(gen())})
 }},{})
 const dispose=[]
 for(const effect of effects)dispose.push((await effect.next()).value)
 assert.deepEqual((await registry.list()).map(p=>p.id),['ptc','minimal','standard','wish-teams'])
 const captain=presets.get('wish-teams').plugins,worker=presets.get('wish-worker-minimal').plugins
 assert.ok(captain.some(p=>p.name==='@deepseek-ai/dsh-tool-executor-ptc'))
 assert.ok(!captainTools.has('run_code'))
 assert.deepEqual(worker.map(p=>p.id),['persona','tool-bash','tool-fs','tool-fs-search','compaction'])
 assert.notEqual(worker[0].config.includeRuntimeContext,false)
 assert.equal(worker.find(p=>p.id==='tool-fs-search').config.sampleOverCapGlobResults,false)
 assert.equal(registry.resolve('wish-worker-minimal'),'wish-worker-minimal')
 assert.match(readFileSync(new URL('../scripts/prepare-teams.mjs',import.meta.url),'utf8'),/agentPreset: 'wish-worker-minimal', maxDepth: 1/)
 for(const key of ['resolve','acquireScope']){
  assert.equal(registry[key]('wish-ptc'),'wish-teams')
  assert.equal(registry[key]('ptc'),'ptc')
  assert.equal(registry[key]('wish-teams'),'wish-teams')
 }
 for(const fn of dispose.reverse())await fn()
 assert.deepEqual([...ids],['ptc','minimal','standard'])
 assert.equal(registry.resolve,lookup)
 assert.equal(registry.acquireScope,lookup)
})

test('Workspace Write commands belong to active writers and never count as verification',async t=>{
 const {installWishTeams}=await import('../lib/wish-ptc.js')
 const {teamId}=await import('../lib/wish-teams.js')
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const cwd=mkdtempSync(join(tmpdir(),'wish-ws-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const captain={id:'lead',header:{cwd,agentPreset:'wish-teams'}}
 const id=teamId(captain),dir=join(cwd,'.agent-teams',id)
 mkdirSync(dir,{recursive:true})
 const member={name:'develop',id:'dev',writeRoot:'download',model:'deepseek-v4.1-flash',provider:'litellm'}
 const task={id:'t1',assignee:'develop',attemptId:'one',status:'in_progress',inScope:['download/']}
 const team={id,captainSessionId:'lead',createdAt:1,members:[member],tasks:[task]}
 const save=()=>writeFileSync(join(dir,'team.json'),JSON.stringify(team))
 save()
 const events=[{type:'subagent/descriptor',data:{label:'agent-teams:'+id+':develop'}}]
 const session={id:'dev',header:{cwd,parentSession:'lead'},snapshotEvents:()=>events,append(type,data){events.push({type,data})}}
 let mode='danger-full-access',created,guard,tool,check,listen
 const agent={session,ctx:{get:key=>key==='sandboxPolicy'?{resolve:()=>({mode})}:undefined},model:{current:()=>({})}}
 const scope={agents:new Map(),on(name,fn){if(name==='agent/created')created=fn;if(name==='session/event')listen=fn},systemPrompt:{context(){}},
  tools:{register(d){if(d.name==='wish_exec')tool=d;if(d.name==='wish_test')check=d},guard(fn){guard=fn}}}
 installWishTeams({inject(deps,cb){if(deps.includes('tools'))cb(scope)}},{home:cwd})
 created({agent})
 assert.equal(events.at(-1).data.mode,'workspace-write')
 for(const role of ['build','develop','relief'])assert.ok(memberTools(role).has('wish_exec'))
 for(const role of ['verify','planner','investigate','scout','recover'])assert.ok(memberTools(role).has('wish_exec'))
 for(const role of ['rea','rescue','model','visual'])assert.ok(!memberTools(role).has('wish_exec'))
 const args={command:'pwd'}
 const run=()=>tool.execute(args,{agent})
 mode='read-only'
 assert.match((await run()).error,/workspace-write/i)
 mode='workspace-write'
 assert.match(guard({agent,name:'bash',arguments:args}),/wish_exec/)
 assert.ok(guard({agent,name:'wish_exec',arguments:{...args,sandbox_permissions:'danger-full-access'}}))
 scope.tools.execute=async({calls:[c]})=>{
  const arguments_=JSON.parse(c.arguments)
  assert.equal(guard({agent,name:c.name,callId:c.id,arguments:arguments_}),undefined)
  return {results:[{result:{content:[{text:c.id+':0'}]}}]}
 }
 assert.equal((await run()).state,'ready')
 assert.match(guard({agent,name:'agent_teams_update_task',arguments:{task_id:'t1',attempt_id:'one',status:'completed',output:'done'}}),/wish_test/)
 const {commandRoot,panelMethods}=await import('../lib/wish-teams.js')
 const emit=(type,data)=>{events.push({type,data});listen(session,events.at(-1))}
 const text=rolePrompt('develop',['performance'])+' PRIVATE'
 assert.match(text,/regression test/)
 const context=kind=>emit('user/message',{source:{kind,sections:[{name:'wish-teams-poteto',text}]}})
 const panel=()=>panelMethods(team,member,cwd)
 context('user')
 assert.ok(!panel()?.labels?.length)
 context('runtime-context')
 assert.ok(panel().labels.includes('性能'))
 assert.equal(panel().state,'pending')
 const finish=()=>guard({agent,name:'agent_teams_update_task',arguments:{task_id:'t1',attempt_id:'one',status:'completed',output:'done'}})
 const verify=()=>check.execute({command:'test -s PRIVATE'},{agent})
 await verify()
 assert.equal(finish(),undefined)
 assert.equal(panel().state,'ready')
 const write=(name,isError)=>{
  emit('tool/call',{name,callId:name})
  emit('tool/result',{message:{isError,source:{kind:'tool',callId:name}}})
 }
 write('edit',true)
 assert.equal(finish(),undefined)
 write('write',false)
 assert.match(finish(),/wish_test/)
 assert.equal(panel().state,'pending')
 assert.equal(panel().edits,1)
 const good=scope.tools.execute
 scope.tools.execute=async({calls:[c]})=>({results:[{result:{content:[{text:c.id+':1'}]}}]})
 await verify()
 assert.equal(panel().unresolved,1)
 assert.match(finish(),/failing wish_test/)
 scope.tools.execute=good
 await verify()
 assert.equal(panel().unresolved,0)
 assert.equal(panel().passed,2)
 assert.equal(panel().checks,3)
 assert.equal(finish(),undefined)
 assert.doesNotMatch(JSON.stringify(panel()),/PRIVATE/)
 assert.equal(panelMethods(team,{...member,id:'other'},cwd),undefined)
 const pause=Promise.withResolvers()
 scope.tools.execute=async batch=>{await pause.promise;return good(batch)}
 const old=verify()
 write('edit',false)
 pause.resolve()
 assert.equal((await old).state,'cancelled')
 assert.match(finish(),/wish_test/)
 assert.equal(panel().state,'pending')
 task.attemptId='new'
 assert.equal(panel(),undefined)
 task.attemptId='one'
 assert.throws(()=>commandRoot(session,'old'),/assignment/)
 task.inScope=['download/narrow/'];save()
 assert.equal(commandRoot(session,'one'),'download/narrow')
 task.inScope=['peer/'];save()
 assert.throws(()=>commandRoot(session,'one'),/scope/)
 task.inScope=['download/file.py'];save()
 assert.throws(()=>commandRoot(session,'one'),/scope/)
 task.inScope=['download/'];task.outOfScope=['download/keep'];save()
 assert.match((await run()).error,/scope/i)
 task.status='failed';save()
 assert.ok(guard({agent,name:'wish_exec',arguments:args}))
})

test('workspace command writes only its directory and uses the network while wish_test stays isolated',async t=>{
 const {workspaceCommand,testCommand,testOutcome}=await import('../lib/wish-scope.js')
 const {existsSync,mkdirSync,writeFileSync}=await import('node:fs')
 const {spawnSync}=await import('node:child_process')
 if(process.platform!=='linux'||!existsSync('/usr/bin/bwrap')||!existsSync('/run/user/'+process.getuid()+'/systemd/private'))return t.skip('Linux user manager unavailable')
 const cwd=mkdtempSync(join(tmpdir(),'wish-net-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 mkdirSync(join(cwd,'.agent-teams'));writeFileSync(join(cwd,'.agent-teams','state'),'ok')
 mkdirSync(join(cwd,'peer'))
 const run=cmd=>spawnSync('systemd-run',['--user','--quiet','--collect','--scope','-p','MemoryMax=512M','-p','TasksMax=64','-p','MemorySwapMax=0','-p','CPUQuota=100%','-p','RuntimeMaxSec=10s','/bin/sh','-c',cmd],{encoding:'utf8',timeout:12000})
 const r=run(workspaceCommand(cwd,'download','echo ok >download/a; test -s /etc/resolv.conf; test ! -e .agent-teams/state; ! touch peer/no; ! touch /outside; git init -q download/repo; git -C download/repo status --short','nonce'))
 assert.equal(r.status,0,r.stdout+r.stderr)
 assert.ok(testOutcome({content:[{text:r.stdout}]},'nonce').observed)
 assert.equal(readFileSync(join(cwd,'download/a'),'utf8').trim(),'ok')
 assert.ok(!existsSync(join(cwd,'peer/no')))
 assert.equal(run(testCommand(cwd,'test ! -e /etc/resolv.conf && ! touch download/no')).status,0)
 mkdirSync(join(cwd,'.wish-work'))
 assert.equal(run(workspaceCommand(cwd,'.','test ! -e .agent-teams/state && ! touch .agent-teams/no && ! touch .wish-work/no && touch local','nonce')).status,0)
 assert.ok(!existsSync(join(cwd,'.wish-work/no')))
 assert.ok(existsSync(join(cwd,'local')))
 symlinkSync(join(cwd,'peer'),join(cwd,'alias'))
 assert.throws(()=>workspaceCommand(cwd,'alias','pwd','nonce'))
})

test('DS and Kimi have real workspace tools and can save independent work without owning the implementation',async t=>{
 const {teamPlan,commandRoot,teamId,memberAccess}=await import('../lib/wish-teams.js')
 const {teamPrompt}=await import('../lib/poteto.js')
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const cwd=mkdtempSync(join(tmpdir(),'wish-role-'))
 t.after(()=>rmSync(cwd,{recursive:true,force:true}))
 const lead={id:'lead',header:{cwd,agentPreset:'wish-teams'}}
 const id=teamId(lead),dir=join(cwd,'.agent-teams',id)
 mkdirSync(dir,{recursive:true})
 const roster=['scout','planner','verify','recover','investigate']
 const members=roster.map(name=>({name,role:'Do not use this text as a path'}))
 const tasks=members.map(({name},n)=>({id:'t'+n,subject:'Check',assignee:name}))
 const plan=teamPlan(lead,{plan:{members,tasks}}).plan
 assert.equal(plan.tasks.length,tasks.length)
 for(const member of plan.members)member.id=member.name
 const save=()=>writeFileSync(join(dir,'team.json'),JSON.stringify({...plan,id,captainSessionId:lead.id}))
 for(const task of plan.tasks){
  const name=task.assignee
  Object.assign(task,{status:'in_progress',attemptId:'one'})
  if(name==='verify')task.kind='review'
  save()
  const s={id:name,header:{cwd,parentSession:lead.id},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+id+':'+name}}]}
  const root=commandRoot(s,'one')
  assert.equal(root,'.wish-work/'+id+'/'+name)
  assert.ok(teamPrompt(s).includes(root))
  for(const tool of ['write','edit'])assert.ok(memberAccess(s,tool,{file_path:root+'/check.py'}))
  assert.ok(memberAccess(s,'wish_exec',{command:'pwd'}))
  assert.ok(!memberAccess(s,'write',{file_path:root+'2/report.md'}))
  assert.ok(!memberAccess(s,'edit',{file_path:'app/main.js'}))
  assert.ok(!memberAccess(s,'bash',{command:'pwd'}))
  task.status='completed'
  save()
  assert.ok(!memberAccess(s,'write',{file_path:root+'/check.py'}))
 }
 const make=(root,other='src')=>teamPlan(lead,{plan:{members:[{name:'planner',writeRoot:root},{name:'develop',writeRoot:other}],tasks:[{id:'a',subject:'Plan',assignee:'planner'}]}})
 assert.equal(make('plans').plan.members[0].writeRoot,'plans')
 assert.throws(()=>make('src/plans'),/disjoint/)
 assert.throws(()=>make('.wish-work/x'))
 assert.throws(()=>make('../outside'))
})
