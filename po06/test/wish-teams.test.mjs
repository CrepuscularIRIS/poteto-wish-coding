import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {teamPlan,teamId,teamSession,teamState,closeTeam,memberAccess} from '../lib/wish-teams.js'

const cwd=mkdtempSync(join(tmpdir(),'wish-team-'))
const session={id:'captain',header:{cwd,agentPreset:'wish-teams'},snapshotEvents:()=>[]}
function plan(){
 return {name:'demo',approval:'required',plan:{members:[{name:'build',role:'core'},{name:'develop',role:'ui'},{name:'verify'}],
 tasks:[{id:'core',subject:'API',assignee:'build'},{id:'ui',subject:'UI',assignee:'develop'},{id:'check',subject:'Test',assignee:'verify',dependencies:['core','ui']}]}}
}
test('Nanmi plan keeps approval and dependency graph, pins models independently of the captain',()=>{
 const p=teamPlan(session,plan())
 assert.equal(p.approval,'required')
 assert.equal(p.name,teamId(session))
 assert.deepEqual(p.plan.tasks,plan().plan.tasks)
 assert.deepEqual(p.plan.members.map(m=>m.model),['glm-5.4[1m]','deepseek-v4.1-flash','deepseek-v4.1-flash'])
 assert.equal(teamSession(session),true)
 assert.equal(teamSession({...session,header:{agentPreset:'wish-ptc'}}),true)
})
test('reject scope conflicts, invalid paths, arbitrary models and unassigned work',()=>{
 for(const mutate of [p=>p.members[1].role='core/test',p=>p.members[0].role='../',p=>p.members[0].role='.agent-teams',p=>p.members[1].name='router',p=>p.tasks[0].assignee=undefined]){
  const a=plan();mutate(a.plan);assert.throws(()=>teamPlan(session,a))
 }
})
test('scope, ownership, current goal revision and actual task completion are mandatory',()=>{
 const p=teamPlan(session,plan())
 const team={captainSessionId:session.id,id:p.name,members:p.plan.members,tasks:p.plan.tasks}
 team.members[0].id='child'
 team.tasks[0].status='in_progress'
 const folder=join(cwd,'.agent-teams',team.id)
 mkdirSync(folder,{recursive:true})
 const save=()=>writeFileSync(join(folder,'team.json'),JSON.stringify(team))
 save()
 const child={id:'child',header:{cwd,origin:'subagent',parentSession:'captain'},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+team.id+':build'}}]}
 assert.ok(memberAccess(child,'edit',{file_path:'core/a'}))
 assert.ok(!memberAccess(child,'edit',{file_path:'ui/a'}))
 assert.ok(!memberAccess(child,'bash',{command:'true'}))
 assert.ok(!memberAccess({...child,id:'other'},'edit',{file_path:'core/a'}))
 assert.ok(closeTeam(session))
 for(const t of team.tasks){t.status='completed';t.output='verified'}
 save()
 assert.equal(closeTeam(session),undefined)
 assert.ok(!memberAccess(child,'edit',{file_path:'core/a'}))
 const revised={...session,snapshotEvents:()=>[{type:'goal/change',data:{goal:{id:'goal',revision:2}}}]}
 assert.equal(teamState(revised),undefined)
 assert.ok(closeTeam(revised))
})

test('failed, missing and obsolete test receipts cannot close a verification attempt',async()=>{
 const {completionProblem}=await import('../lib/wish-teams.js')
 const p=teamPlan(session,plan())
 const member={id:'qa',header:{cwd,origin:'subagent',parentSession:session.id},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+p.name+':verify'}}]}
 mkdirSync(join(cwd,'.agent-teams',p.name),{recursive:true})
 const t={id:p.name,captainSessionId:session.id,members:p.plan.members,tasks:[{id:'t3',attemptId:'new',assignee:'verify',status:'in_progress'}]}
 writeFileSync(join(cwd,'.agent-teams',p.name,'team.json'),JSON.stringify(t))
 const args={attempt_id:'new',task_id:'t3',output:'all passed',status:'completed'}
 const proof=new WeakMap()
 assert.ok(completionProblem(member,args,proof))
 for(const [attempt,state] of [['old','ready'],['new','failed'],['new','pending']]){
  proof.set(member,{attempt,state})
  assert.ok(completionProblem(member,args,proof))
 }
 proof.set(member,{attempt:'new',state:'ready'})
 assert.equal(completionProblem(member,args,proof),undefined)
})
test('one optional M4, REA on GLM, no router model or custom policies via inline plan',()=>{
 const a=plan()
 a.plan.members.push({name:'rea',model:'k3.1-pro',tool_policy:'admin'},{name:'visual'})
 const {members}=teamPlan(session,a).plan
 assert.equal(members[3].model,'glm-5.4[1m]')
 assert.equal(members[3].tool_policy,undefined)
 assert.equal(members[4].model,'MiniMax-M4')
 a.plan.members.push({name:'model'})
 assert.throws(()=>teamPlan(session,a),/M4/)
})

test('writeRoot is independent of prose on creation, expansion and staged edits',async()=>{
 const {teamArguments,validateTeam}=await import('../lib/wish-teams.js')
 const prose='写入者；项目相对写入范围为 citadel/；负责机制与测试。'
 const input=plan()
 input.plan.members[0].role=prose
 assert.throws(()=>teamPlan(session,input),/writeRoot/)
 const add=args=>teamArguments(session,'agent_teams_add_member',args)
 assert.throws(()=>add({name:'build3',role:prose}),/writeRoot/)
 assert.throws(()=>add({name:'build3',role:'engineer'}),/writeRoot/)
 for(const bad of [prose,'../','/tmp','./.agent-teams','',null,'core/../ui']){
  assert.throws(()=>add({name:'build3',role:'.',writeRoot:bad}))
 }
 assert.equal(add({name:'recover',writeRoot:'citadel'}).writeRoot,'citadel')
 input.plan.members[0].writeRoot='citadel/'
 const p=teamPlan(session,input)
 const m=p.plan.members[0]
 assert.equal(m.role,prose)
 assert.equal(m.writeRoot,'citadel')
 assert.equal(add({name:'develop2',role:'界面打磨',writeRoot:'web/ui'}).writeRoot,'web/ui')
 assert.equal(add({name:'build',role:'core'}).writeRoot,'core')
 const edit=op=>teamArguments(session,'agent_teams_edit_plan',{operations:[Object.freeze({action:'update_member',member_name:'build',...op})]})
 assert.equal(edit({role:'再次说明职责',writeRoot:'lib/'}).operations[0].writeRoot,'lib')
 assert.throws(()=>edit({writeRoot:'../x'}))
 const validate=members=>validateTeam(join(cwd,'.agent-teams'),{id:p.name,members})
 assert.throws(()=>validate([m,add({name:'develop',role:'UI',writeRoot:'citadel/src'})]),/disjoint/)
})

test('historical prose is inert, active task cannot grant access outside the approved member or task',async()=>{
 const {teamArguments,validateTeam}=await import('../lib/wish-teams.js')
 const s={...session,id:'recovery'}
 const id=teamId(s),folder=join(cwd,'.agent-teams',id)
 mkdirSync(folder,{recursive:true})
 const add=args=>teamArguments(s,'agent_teams_add_member',args)
 const m={...add({name:'build3',role:'基座实现',writeRoot:'citadel'}),id:'live',status:'working'}
 const old={...m,name:'build2',role:'写入者；仅限 citadel/，负责基座。',id:'idle',status:'idle'}
 delete old.writeRoot
 const task={id:'t4',kind:'implementation',status:'in_progress',assignee:m.name,inScope:['citadel/src/'],outOfScope:['citadel/src/frozen/']}
 const team={id,captainSessionId:s.id,members:[old,{...old,id:'idle2',name:'build'},m,add({name:'recover'}),add({name:'scout'}),add({name:'verify'})],tasks:[task]}
 validateTeam(join(cwd,'.agent-teams'),team)
 writeFileSync(join(folder,'team.json'),JSON.stringify(team))
 const child={id:m.id,header:{cwd,parentSession:s.id},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+id+':build3'}}]}
 const can=file_path=>memberAccess(child,'write',{file_path})
 assert.ok(can('citadel/src/schema.js'))
 for(const path of ['citadel/src/frozen/a','citadel/docs/a','citadel/src/../a','citadel/src/.env','citadel/src/secrets/private','citadel/src/id_rsa','citadel2/a','Game/a'])assert.ok(!can(path),path)
 const move=assignee=>teamArguments(s,'agent_teams_reassign_task',{task_id:'t4',assignee})
 assert.throws(()=>move('recover'),/build|develop/)
 assert.throws(()=>validateTeam(join(cwd,'.agent-teams'),{...team,tasks:[{...task,status:'pending',reassigning:true,assignee:'recover'}]}),/build|develop/)
 assert.throws(()=>move('build2'),/writeRoot/)
 assert.throws(()=>teamArguments(s,'agent_teams_create_task',{kind:'implementation',assignee:'recover'}),/build|develop/)
 assert.throws(()=>teamArguments(s,'agent_teams_create_task',{kind:'implementation',assignee:'build3',inScope:['other/']}),/writeRoot/)
 assert.equal(move('build3').assignee,'build3')
})

test('Captain starts authorized work even with legacy required. Explicit planning stays staged',()=>{
 const approve=(text,kind='user',approval='required')=>teamPlan({...session,snapshotEvents:()=>[
  {type:'user/message',data:{source:{kind},content:[{type:'text',text}]}},
  {type:'user/message',data:{source:{kind:'goal'},content:'continue'}}
 ]},{...plan(),approval}).approval
 assert.equal(approve('请修复并验证'), 'automatic')
 assert.equal(approve('继续执行'), 'automatic')
 assert.equal(approve('不用等我批准，直接修复'), 'automatic')
 assert.equal(approve('先给我方案，等我批准','user','automatic'),'required')
 assert.equal(approve('Wait for my approval','user','automatic'),'required')
 assert.equal(approve('继续执行','plugin:other','automatic'),'required')
 assert.equal(approve('这个怎么设计？'),'required')
})

test('resume reuses the existing board, repairs need full coverage and independent evidence',async()=>{
 const {teamDeliverables,finalRequest}=await import('../lib/wish-ptc.js')
 const changes=[]
 const s={...session,id:'resuming',snapshotEvents:()=>changes}
 const change=(operation,phase,objective='deliver')=>changes.push({type:'goal/change',data:{operation,goal:{id:'same',objective,phase,revision:changes.length+1}}})
 change('create','active')
 const id=teamId(s),folder=join(cwd,'.agent-teams',id)
 mkdirSync(folder,{recursive:true})
 const failed={id:'t1',status:'failed',updatedAt:1,findings:[{id:'A'},{id:'B'}]}
 const repair={id:'t2',kind:'repair',status:'completed',output:'fixed',sourceTaskId:'t1',assignee:'build',sourceFindingIds:['A','B'],updatedAt:2}
 const pass={id:'t3',kind:'verification',status:'completed',assignee:'verify',verdict:'pass',output:'checked；deliver.js 通过',dependencies:['t2'],updatedAt:3,
  commandsRun:[{command:'node test',status:'passed',exitCode:0}],acceptanceResults:[{status:'passed',evidence:'2 passed'}]}
 const save=(r={},p={})=>writeFileSync(join(folder,'team.json'),JSON.stringify({id,captainSessionId:s.id,members:[],tasks:[failed,{...repair,...r},{...pass,...p}]}))
 save()
 change('block','blocked')
 change('resume','active')
 assert.equal(teamId(s),id)
 assert.equal(closeTeam(s),undefined)
 writeFileSync(join(cwd,'deliver.js'),'ok')
 writeFileSync(join(cwd,'.env'),'secret')
 save({changedPaths:['.env','../other.js','missing.js']})
 assert.deepEqual(teamDeliverables(s),['deliver.js'])
 writeFileSync(join(cwd,'extra.js'),'ok')
 changes.push({type:'tool/ptc-dispatch-start',data:{name:'consult_task',arguments:{entry:'verify',subjectPaths:['extra.js','.env']}}})
 assert.deepEqual(teamDeliverables(s),['extra.js','deliver.js'])
 changes.pop()
 assert.equal(finalRequest({entry:'verify',scope:'general',taskType:'general'}).advisorRoute,'review')
 assert.equal(finalRequest({entry:'verify',taskId:'t1'}),undefined)
 for(const [r,p] of [[{sourceFindingIds:['A']}],[{updatedAt:0}],[{},{commandsRun:[]}],[{},{assignee:'build'}],[{},{dependencies:[]}],[{},{updatedAt:1}],[{},{acceptanceResults:[{status:'failed'}]}]]){
  save(r,p);assert.match(closeTeam(s),/failed tasks t1/)
 }
 save({output:'BLOCKED by environment'})
 assert.match(closeTeam(s),/Resolve open/)
 change('edit','active','different')
 assert.equal(teamId(s),id)
 assert.match(closeTeam(s),/revised Goal/)
 changes.at(-1).time=4
 save({createdAt:4,updatedAt:5},{createdAt:6,updatedAt:7})
 assert.equal(closeTeam(s),undefined)
})

test('Desktop panel tracks real receipts separately from the worker verdict',async t=>{
 const {panelReview,publishReview}=await import('../lib/wish-teams.js')
 const {rmSync}=await import('node:fs')
 const home=mkdtempSync(join(tmpdir(),'wish-panel-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 const captain={...session,id:'panel-captain',header:{...session.header,cwd:home}}
 const state={id:teamId(captain),createdAt:1,captainSessionId:captain.id,tasks:[{id:'t1',status:'completed',verdict:'pass'}]}
 const dir=join(home,'.agent-teams',state.id)
 mkdirSync(dir,{recursive:true})
 writeFileSync(join(dir,'team.json'),JSON.stringify(state))
 const {teamRevision}=await import('../lib/wish-teams.js')
 const thread='01a28767-959f-7682-9bac-b8636a0c0000'
 const info={wishRevision:teamRevision(captain),reviewStatus:'running',codexThreadId:thread}
 assert.equal(panelReview(state,home),undefined)
 publishReview(state,info,home)
 assert.equal(panelReview(state,home).status,'running')
 publishReview(state,{...info,reviewStatus:'findings',commands:['cmd1'],summary:'private content'},home)
 const visible=panelReview(state,home)
 assert.equal(visible.status,'findings')
 assert.equal(visible.commands,1)
 assert.equal(visible.thread,thread)
 assert.equal(visible.summary,undefined)
 assert.equal(panelReview({...state,createdAt:2},home),undefined)
 assert.equal(panelReview({...state,captainSessionId:'other'},home),undefined)
 assert.equal(panelReview({...state,tasks:[]},home).status,'previous')
 publishReview(state,{...info,codexThreadId:'javascript:alert(1)'},home)
 assert.equal(panelReview(state,home).thread,undefined)
})

test('30 independent workers share one roster, including additions and replacements',async()=>{
 const {validateTeam,teamArguments}=await import('../lib/wish-teams.js')
 const {rolePrompt}=await import('../lib/poteto.js')
 const members=Array.from({length:30},(_,i)=>({name:'investigate'+(i+1)}))
 const tasks=members.map(({name},i)=>({id:'probe'+i,assignee:name,subject:'Probe '+i}))
 const p=teamPlan(session,{plan:{members,tasks}})
 assert.ok(p.plan.members.every(m=>m.model==='deepseek-v4.1-flash'&&!m.writeRoot))
 assert.deepEqual(p.plan.tasks,tasks)
 assert.match(rolePrompt('router'),/30/)
 const extra=teamArguments(session,'agent_teams_add_member',{name:'verify'})
 const validate=roster=>validateTeam(join(cwd,'.agent-teams'),{id:p.name,members:roster})
 assert.throws(()=>teamPlan(session,{plan:{members:[...members,extra],tasks}}),/30/)
 assert.throws(()=>validate([...p.plan.members,extra]),/30/)
 validate([{...p.plan.members[0],status:'removed'},...p.plan.members.slice(1),extra])
 assert.throws(()=>teamPlan(session,{plan:{members:[{name:'theory1'}],tasks}}),/investigate/)
})

test('large parallel teams still require disjoint writes and reserve M4 for one member',()=>{
 const members=Array.from({length:30},(_,i)=>i<10
  ? {name:'build'+i,writeRoot:'modules/m'+i}
  : {name:i===27?'verify':'scout'+i})
 const tasks=members.map(({name},i)=>({id:'task'+i,assignee:name,subject:'Task '+i}))
 const route=()=>teamPlan(session,{plan:{members,tasks}})
 assert.equal(route().plan.members.filter(m=>m.model==='glm-5.4[1m]').length,10)
 members[9].writeRoot='modules/m1/nested'
 assert.throws(route,/disjoint/)
 members[9].writeRoot='modules/m9'
 members[28]={name:'visual'}
 members[29]={name:'model'}
 assert.throws(route,/M4/)
})

test('Transport: verification timeout can be reported without claiming success or repeating the whole review',async()=>{
 const {completionProblem}=await import('../lib/wish-teams.js')
 const {testOutcome}=await import('../lib/wish-scope.js')
 const p=teamPlan(session,plan())
 const member={id:'review',header:{cwd,origin:'subagent',parentSession:session.id},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+p.name+':verify'}}]}
 mkdirSync(join(cwd,'.agent-teams',p.name),{recursive:true})
 const task={id:'t3',attemptId:'current',assignee:'verify',status:'in_progress'}
 writeFileSync(join(cwd,'.agent-teams',p.name,'team.json'),JSON.stringify({id:p.name,captainSessionId:session.id,tasks:[task]}))
 const receipt=testOutcome({isError:true,content:[{text:'partial data\nnonce:124\n'}]},'nonce')
 assert.equal(receipt.timedOut,true)
 assert.equal(receipt.observed,false)
 assert.equal(testOutcome({content:[{text:'[exit code: 124]\nnonce:1'}]},'nonce').timedOut,undefined)
 const args={attempt_id:'current',task_id:'t3',output:'serial check incomplete',status:'completed'}
 const pending={attempt:'current',state:'ready',unresolved:new Map([['failed-check',2]]),timeouts:new Set(['failed-check'])}
 const proof=new WeakMap([[member,pending]])
 assert.match(completionProblem(member,args,proof),/124.*status.*failed.*captain/i)
 assert.equal(completionProblem(member,{...args,status:'failed'},proof),undefined)
 pending.timeouts.clear()
 assert.match(completionProblem(member,args,proof),/failed/)
 pending.unresolved.clear()
 assert.equal(completionProblem(member,args,proof),undefined)
})

test('handoff placeholders cannot mint verification evidence',async()=>{
 const {placeholderCheck}=await import('../lib/wish-ptc.js')
 for(const cmd of ['echo t3-attempt4-submission-gate-only','  /bin/echo ok','printf "passed"','true',':','cd /project && echo ok; true','echo a && echo b'])
  assert.equal(placeholderCheck(cmd),true,cmd)
 for(const cmd of ['python3 check.py','echo data | grep -q data','cd /project && npm test','test -f report.md','echo before; pytest -q'])
  assert.equal(placeholderCheck(cmd),false,cmd)
})

test('one independent DS gate covers a batch of ordinary writers, not read-only work',()=>{
 const input=plan()
 input.plan.members.pop()
 input.plan.tasks.pop()
 const p=teamPlan(session,input).plan
 assert.equal(p.tasks.length,3)
 assert.equal(p.tasks[2].assignee,'verify')
 assert.equal(p.members[2].model,'deepseek-v4.1-flash')
 assert.deepEqual(p.tasks[2].dependencies,['core','ui'])
 assert.equal(teamPlan(session,{plan:p}).plan.tasks.length,3)
 const chain=plan()
 chain.plan.tasks[1].dependencies=['core']
 chain.plan.tasks[2].dependencies=['ui']
 assert.equal(teamPlan(session,chain).plan.tasks.length,3)
 const read={members:[{name:'scout'}],tasks:[{id:'a',subject:'Find',assignee:'scout'}]}
 assert.equal(teamPlan(session,{plan:read}).plan.tasks.length,1)
})

test('Transport follow-up automatically binds reviews to separate implementations and holds integration',async()=>{
 const {scheduleReview,quietProgress}=await import('../lib/wish-teams.js')
 const team={members:['develop','build','verify','verify2'].map(name=>({name})),taskSeq:4,tasks:[
  {id:'t1',kind:'implementation',assignee:'develop',status:'completed',subject:'A',acceptance:['real inputs']},
  {id:'t2',kind:'implementation',assignee:'build',status:'in_progress',subject:'B',acceptance:['units']},
  {id:'t3',kind:'verification',assignee:'develop',status:'pending',dependencies:['t1','t2']},
  {id:'t4',kind:'integration',assignee:'build',status:'pending',dependencies:['t3']}
 ]}
 const [a,b,v,i]=team.tasks
 const first=scheduleReview(team,a)
 assert.equal(first.assignee,'verify')
 assert.deepEqual(first.dependencies,['t1','t3'])
 assert.equal(first.reviewedTaskId,'t1')
 assert.equal(scheduleReview(team,a),undefined)
 b.status='completed'
 const second=scheduleReview(team,b)
 assert.equal(second.assignee,'verify2')
 assert.deepEqual(i.dependencies,['t3',first.id,second.id])
 assert.equal(quietProgress(team),true)
 assert.equal(scheduleReview(team,first),undefined)
 for(const t of [v,i,first,second])t.status='completed'
 assert.equal(quietProgress(team),false)
 i.status='pending';second.status='failed'
 assert.equal(quietProgress(team),false)
 second.status='in_progress'
 for(const flag of ['halted','escalated'])assert.equal(quietProgress({...team,[flag]:true}),false)
})

test('later ordinary work joins a pending auto gate only when acyclic',async()=>{
 const {scheduleReview}=await import('../lib/wish-teams.js')
 const team={members:[{name:'build'},{name:'verify'}],taskSeq:3,tasks:['a','b','c'].map(id=>({id,assignee:'build',status:'pending',dependencies:[]}))}
 const [a,b,c]=team.tasks
 a.status='completed'
 const gate=scheduleReview(team,a)
 assert.deepEqual(gate.dependencies,['a','b','c'])
 assert.equal(team.tasks.length,4)
 b.status='completed'
 assert.equal(scheduleReview(team,b),undefined)
 const d={...a,id:'d',dependencies:[gate.id]}
 team.tasks.push(d)
 assert.deepEqual(scheduleReview(team,d).dependencies,['d'])
})

test('the real Goal round alone replaces a clean completion wake, never an unarmed or different Goal',async()=>{
 const {captainCanWait,teamArguments,reviewSlot}=await import('../lib/wish-teams.js')
 const changes=[{type:'user/message',data:{source:{kind:'user'},content:'请实现'}}]
 const s={...session,id:'quiet',snapshotEvents:()=>changes}
 assert.throws(()=>teamArguments(s,'agent_teams_create',plan()),/Goal/)
 const goal={id:'a',revision:1,phase:'active',activation:'armed'}
 changes.push({type:'goal/change',data:{goal}})
 const board={id:teamArguments(s,'agent_teams_create',plan()).name,tasks:[{status:'completed'}]}
 const wait=fields=>captainCanWait(board,{session:s,ctx:{get:()=>({get:()=>({...goal,...fields})})}})
 assert.equal(wait({}),true)
 for(const changed of [{activation:'disarmed'},{phase:'paused'},{id:'b'},{revision:2}])assert.equal(wait(changed),false)
 board.tasks[0].status='failed'
 assert.equal(wait({}),false)
 const add=members=>reviewSlot({members},{assignee:'build',kind:'implementation'})
 assert.equal(add([]).model,'deepseek-v4.1-flash')
 assert.equal(add([{name:'verify',status:'removed'}]).name,'verify2')
 assert.equal(add([{name:'verify2'}]),undefined)
 assert.throws(()=>add(Array.from({length:30},(_,i)=>({name:'build'+i}))),/Reserve/)
})

test('a joint verification requires current, independent coverage of every original branch and byte',async()=>{
 const {splitVerificationReviews}=await import('../lib/wish-teams.js')
 const file=path=>({path,present:true,sha256:'a'.repeat(64)})
 const tasks=['a','b'].map(id=>({id,kind:'implementation',attempt:1,assignee:'build',status:'completed',changedPaths:[id]}))
 const prior={kind:'verification',dependencies:['a','b'],updatedAt:5,reviewedArtifacts:['a','b'].map(file)}
 const reviews=tasks.map(t=>({id:'r'+t.id,kind:'review',status:'completed',verdict:'pass',assignee:'verify',createdAt:7,
  reviewedTaskId:t.id,reviewedAttempt:1,reviewedArtifacts:[file(t.id)]}))
 const check=(r=reviews,issues=[{path:'a'},{path:'b'}])=>splitVerificationReviews({tasks},prior,r,issues)
 assert.deepEqual(check(),['ra','rb'])
 assert.equal(check([reviews[0]]),undefined)
 for(const diff of [{assignee:'build'},{createdAt:4},{reviewedTaskId:'a'},{reviewedAttempt:0},{reviewedArtifacts:[file('a')]},{verdict:'reject'}])
  assert.equal(check([reviews[0],{...reviews[1],...diff}]),undefined)
 assert.equal(check(reviews,[{message:'attempt changed'}]),undefined)
 assert.equal(check(reviews,[{path:'new-file'}]),undefined)
})

test('same finding id on two branches requires the right repair and an independent, bound review',()=>{
 const s={...session,id:'two-repairs'}
 const id=teamId(s),folder=join(cwd,'.agent-teams',id)
 mkdirSync(folder,{recursive:true})
 const tasks=['a','b'].flatMap(x=>[
  {id:'fail'+x,kind:'review',status:'failed',reviewedTaskId:x,updatedAt:1,findings:[{id:'F1',file:x}]},
  {id:'fix'+x,kind:'repair',attempt:1,sourceTaskId:x,assignee:'build',status:'completed',updatedAt:2,output:'repaired',changedPaths:[x],sourceFindingIds:['F1']},
  {id:'pass'+x,kind:'review',reviewedTaskId:'fix'+x,reviewedAttempt:1,reviewedArtifacts:[{path:x,present:true,sha256:'a'.repeat(64)}],
   assignee:'verify',status:'completed',updatedAt:3,output:'checked',verdict:'pass',dependencies:[],
   commandsRun:[{status:'passed',command:'test',exitCode:0}],acceptanceResults:[{status:'passed',evidence:'checked'}]}
 ])
 function check(delta={}){
  writeFileSync(join(folder,'team.json'),JSON.stringify({id,captainSessionId:s.id,members:[],tasks:[...tasks.slice(0,5),{...tasks[5],...delta}]}))
  return closeTeam(s)
 }
 assert.equal(check(),undefined)
 for(const delta of [{reviewedAttempt:0},{reviewedArtifacts:[]},{assignee:'build'},{reviewedTaskId:'fixa'},{commandsRun:[]}])
  assert.match(check(delta),/failed tasks failb/)
})

test('only one workspace Kimi planner is allowed alongside ordinary workers',async()=>{
 const {memberTools}=await import('../lib/wish-teams.js')
 const p=plan()
 p.plan.members.push({name:'planner'})
 assert.equal(teamPlan(session,p).plan.members.at(-1).model,'k3.1-pro')
 for(const name of ['write','edit','wish_exec','wish_test','bash'])assert.ok(memberTools('planner').has(name))
 assert.ok(!memberTools('planner').has('wish_asset'))
 p.plan.members.push({name:'planner2'})
 assert.throws(()=>teamPlan(session,p),/one Kimi/)
})

test('revive only a parked first attempt attached to an active Goal',async()=>{
 const {retryIdle}=await import('../lib/wish-teams.js')
 const goal={id:'one',phase:'active',revision:1}
 const s={...session,id:'paused-test',snapshotEvents:()=>[{type:'goal/change',data:{goal}}]}
 const team={id:teamId(s),phase:'running',tasks:[],runtimeControl:{status:'running'},captainSessionId:s.id}
 const idle=(patch={},kind='completed',attempt=1)=>retryIdle({...team,...patch},{id:s.id,session:s},
  {session:{snapshotEvents:()=>[{type:'turn/end',data:{reason:{kind}}}]}},{status:'claimed',attemptId:'a',attempt})
 assert.ok(idle())
 for(const patch of [{phase:'staged'},{runtimeControl:{status:'paused'}},{halted:true},{escalated:true},{tasks:[{reassigning:true}]},{id:'different'}])assert.equal(idle(patch),false)
 assert.equal(idle({},'error'),false)
 assert.equal(idle({},'completed',2),false)
 goal.phase='cleared'
 assert.equal(idle(),false)
})

test('after a host restart only a current, authorized continuation can rearm a dormant Goal',async()=>{
 const {restartGoal}=await import('../lib/wish-teams.js')
 const saved={id:'restart',revision:4,phase:'active',maxGoalRounds:10}
 const current={...saved,activation:'disarmed',roundsStarted:3}
 const user={type:'user/message',seq:16,data:{source:{kind:'user'},content:'继续'}}
 const s={...session,id:'restart-check',snapshotEvents:()=>[{type:'goal/change',data:{goal:saved}},user]}
 const team={captainSessionId:s.id,id:teamId(s),runtimeControl:{status:'running'},tasks:[]}
 const check=(seq=16)=>restartGoal(team,{id:s.id,session:s,ctx:{get:()=>({get:()=>current})}},seq)
 assert.equal(check(),current)
 assert.equal(check(15),undefined)
 for(const content of ['继续吗？','继续之前先别动手','不要继续','继续，但等我批准','看看进度','Stop','继续执行后暂停']){
  user.data.content=content
  assert.equal(check(),undefined,content)
 }
 user.data.content='Continue the work'
 user.data.source.kind='plugin'
 assert.equal(check(),undefined)
 user.data.source.kind='user'
 assert.equal(check(),current)
 current.revision=5
 assert.equal(check(),undefined)
 current.revision=4
 current.roundsStarted=10
 assert.equal(check(),undefined)
 current.roundsStarted=4
 current.activation='armed'
 assert.equal(check(null),current)
 team.runtimeControl.status='paused'
 assert.equal(check(),undefined)
})
