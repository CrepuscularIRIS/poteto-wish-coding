import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {teamId,teamRevision} from '../lib/wish-teams.js'
import {runIndependentProbe} from '../lib/advisor-investigation.js'
test('reject invalid or ambiguous sequences before launch',async()=>{
 const a={tool:'click',arguments:{name:'ok'}}
 for(const extra of [{uiActions:[]},{uiActions:[a],uiAction:a},{uiActions:Array(5).fill(a)},{uiActions:[null]}]){
 const r=await runIndependentProbe({depth:'full',enabled:true,root:'/tmp'}, {description:'x',script:'true',surface:'browser',...extra})
 assert.equal(r.ok,false)
 }
})
test('only a matching PTC complete attempt permits one Desktop review in this turn',async()=>{
 const home=mkdtempSync(join(tmpdir(),'goal-final-')),old=process.env.DSH_HOME
 process.env.DSH_HOME=home
 const cleanup=[],defs=new Map(),guards=[],listeners=[],middleware={}
 const effect=fn=>{const off=fn();if(typeof off==='function')cleanup.push(off)}
 const tools={schemas:()=>[...defs.values()],register:t=>{defs.set(t.name,t);return ()=>{}},guard:fn=>{guards.push(fn);return ()=>{}}}
 const agents=new Map(),stopped=[],hooks=[]
 let installWish
 const ctx={effect,get:k=>k==='tools'?tools:k==='agents'?agents:null,on(name,fn){
   if(name==='session/event')hooks.push(fn)
   return ()=>{}
 },inject(names,cb){
   if(names.join(',')==='agents,subagents,tools,systemPrompt')installWish=cb
   if(names[0]==='subagents')cb({effect,subagents:{interrupt:(id,auth)=>stopped.push([id,auth.kind,auth.agent])}})
   if(names.includes('tools')&&names.includes('llm'))cb({effect,tools,llm:{},on:(name,fn)=>{listeners.push(name);middleware[name]=fn;return ()=>{}}})
 }}
 try{
  writeFileSync(join(home,'po06.json'),JSON.stringify({settingsVersion:1,enabled:true,rollout:{mode:'all'},advisor:true,readTools:true}))
  const mod=await import('../lib/index.js?final-only')
  const source={id:'t2',assignee:'build',status:'completed',inScope:['src/'],outOfScope:['src/locked.js']}
  const board={runtimeControl:{status:'running'},members:[{name:'build',status:'idle',writeRoot:'src/'},{name:'verify',status:'idle'}],tasks:[source]}
  const finding={reviewStatus:'findings',nativeTurnId:'turn',summary:'x'.repeat(1100)+'important gap'}
  const repair=mod.desktopRepairTask(board,finding)
  assert.equal(repair.assignee,'build')
  assert.deepEqual(repair.dependencies,['t2'])
  assert.deepEqual(repair.inScope,source.inScope)
  assert.deepEqual(repair.outOfScope,source.outOfScope)
  assert.match(repair.description,/important gap/)
  for(const b of [{halted:true},{members:[]},{tasks:[source,repair].map(t=>({...t,status:'completed'}))},{tasks:[source,{...source,assignee:'develop'}]}])
    assert.equal(mod.desktopRepairTask({...board,...b},finding),undefined)
  for(const reviewStatus of ['incomplete','no-findings'])assert.equal(mod.desktopRepairTask(board,{...finding,reviewStatus}),undefined)
  const oldGoal={id:'older-order',revision:2,objective:'first'}
  const oldKey=createHash('sha256').update(JSON.stringify(['first','goal',oldGoal.id,2,'first'])).digest('hex').slice(0,32)
  mkdirSync(join(home,'autopilot-reviews'),{recursive:true})
  writeFileSync(join(home,'autopilot-reviews',oldKey+'.json'),JSON.stringify({codexThreadId:'old-thread'}))
  const latest={...oldGoal,revision:7,objective:'after repair'}
  assert.equal(mod.desktopAttempt('first',latest,[{type:'goal/change',data:{goal:oldGoal}}]).spent,true)
  assert.equal(mod.desktopAttempt('restored',latest,[]).spent,true)
  assert.equal(mod.desktopAttempt('first',{...latest,id:'independent'},[]).spent,false)
  // Legacy enabled flag must never opt old installs back into handoff reviews.
  mod.apply(ctx,{metaSupervisor:true,acceptanceUI:{binary:'unused'},codexReview:{binary:'invalid-test-only',uiCheckpoints:true}})
  const events=[{type:'user/message',seq:1,data:{id:'u',source:{kind:'user'},content:[{type:'text',text:'验收网页点击'}]}}]
  const add=(type,data={})=>events.push({seq:events.length+1,type,data})
  const session={id:'app',header:{cwd:home,agentPreset:'ptc'},snapshotEvents:()=>events}
  mod.adapter.enableGate.set(session.id,{enabled:true,code:'test-enabled'})
  const goal={id:'goal-test',revision:1,phase:'active',objective:'打开网页点击按钮'}
  const exec={agent:{session}}
  const close=(args={})=>guards[0]({...exec,name:'update_goal',arguments:{goal_id:goal.id,revision:goal.revision,action:'complete',...args}})
  const consult=(opts={advisorRoute:'review',scope:'general'})=>defs.get('consult_task').execute({question:'review',...opts},exec)
  const denied=async(args)=>assert.equal((await consult(args)).reason,'codex-final-close-required')
  assert.ok(!listeners.includes('session/event'))
  await denied()
  add('goal/change',{goal})
  agents.set(session.id,exec.agent)
  const tool=(name,args)=>guards[0]({...exec,name,arguments:args})
  for(const name of ['subagent','subagent_fork']){
    for(const args of [{name:'review-r49a'},{description:'只读复核 PR #72'},{prompt:'你是独立审查者，只找真问题'},{description:'Review PR #82'}])
      assert.match(tool(name,args),/locally/)
    for(const args of [{name:'manager-r46d',description:'阶段报告与交接文件'},{description:'实现代码审查页面'},{description:'Fix preview rendering'},{name:'lookup',prompt:'Inspect the API definition.'}])
      assert.equal(tool(name,args),undefined)
  }
  for(const name of ['review-r48a','implement','review-idle']){
    agents.set(name+'-id',{status:name==='review-idle'?'idle':'running'})
    add('subagent/catalog',{name,childId:name+'-id'})
  }
  for(const agent of ['review-r48a','review-r48a-id'])assert.match(tool('send_message',{agent,message:'再确认一轮'}),/locally/)
  assert.equal(tool('send_message',{agent:'implement',message:'add tests'}),undefined)
  assert.equal(tool('interrupt_agent',{agent:'review-r48a'}),undefined)
  session.header.agentPreset='standard'
  assert.equal(tool('subagent',{name:'review-r49a'}),undefined)
  session.header.agentPreset='ptc'
  add('tool/ptc-dispatch',{name:'read_image',arguments:{path:'app.png'}})
  add('todo/write',{todos:[{status:'completed',content:'完成页面'}]})
  add('subagent/catalog',{name:'review-r48'})
  add('step/end');add('turn/end')
  add('user/message',{source:{kind:'goal',goalId:goal.id,revision:1,round:2}})
  await denied()
  await denied({entry:'verify',taskType:'long_horizon'})
  for(const action of ['blocked','pause','resume','edit'])assert.equal(close({action}),undefined)
  for(const args of [{goal_id:'older'},{revision:2}]){close(args);await denied()}
  session.header.agentPreset='standard'
  assert.equal(close(),undefined);await denied()
  session.header.agentPreset='wish-ptc'
  const teamDir=join(home,'.agent-teams',teamId(session))
  mkdirSync(teamDir,{recursive:true})
  const state={id:teamId(session),captainSessionId:session.id,members:[],tasks:[{status:'completed',output:'tested'}]}
  const save=()=>writeFileSync(join(teamDir,'team.json'),JSON.stringify(state))
  save()
  await denied()
  const stops=[]
  exec.agent.ctx={get:name=>name==='goals'?{block:(agent,ref,reason)=>stops.push({agent,ref,reason})}:undefined}
  const request={...exec,signal:AbortSignal.timeout(8000),name:'update_goal',arguments:{action:'complete',goal_id:goal.id,revision:1}}
  const allow=async()=>({kind:'allow'}),accept=async()=>({kind:'accept'})
  const pre=middleware['tools/pre-execute'],post=middleware['tools/post-execute']
  const cold=mod.adapter.enableGate
  const ensure=cold.ensure,statusFor=cold.statusFor
  let ready=false
  try{
    cold.ensure=()=>ready?{enabled:true}:{status:'resolving',enabled:false}
    cold.statusFor=()=>{ready=true;return {enabled:true}}
    assert.equal((await pre(request,allow)).kind,'allow')
    assert.ok(ready)
  }finally{cold.ensure=ensure;cold.statusFor=statusFor}
  writeFileSync(join(home,'deliver.js'),'ok')
  state.tasks[0].changedPaths=['deliver.js']
  save()
  const message=guards[0](request)
  assert.match(message,/consult_task/)
  const resultError={isError:true,error:{message}}
  assert.equal((await post({...request},resultError,accept)).kind,'accept')
  const auto=await post(request,resultError,accept)
  assert.match(auto.feedback[0].text,/codex-review-absolute-binary-required/)
  assert.equal(stops.at(0).agent,exec.agent)
  assert.equal(stops.at(0).reason.code,'desktop-acceptance-unavailable')
  assert.deepEqual(stops.at(0).ref,{id:goal.id,revision:goal.revision})
  assert.equal((await post(request,resultError,accept)).kind,'accept')
  assert.equal(stops.length,1)
  delete exec.agent.ctx
  await denied()
  assert.match(close(),/consult_task/)
  add('turn/end');await denied()
  session.header.agentPreset='ptc'
  assert.match(close(),/consult_task/)
  add('turn/end');await denied()
  assert.match(close(),/consult_task/)
  add('goal/change',{goal:{...goal,revision:2}});await denied()
  add('goal/change',{goal})
  assert.match(close(),/consult_task/)
  assert.equal((await consult()).reason,'desktop-deliverable-path-required')
  writeFileSync(join(home,'demo.html'),'demo')
  assert.match(close(),/consult_task/)
  const result=await consult({advisorRoute:'review',scope:'general',subjectPaths:['demo.html']})
  assert.match(result.reason,/codex-review-absolute-binary-required/,JSON.stringify(result).slice(0,300))
  await denied()
  const dir=join(home,'autopilot-reviews')
  mkdirSync(dir,{recursive:true})
  const key=createHash('sha256').update(JSON.stringify([session.id,'goal',goal.id,goal.revision,goal.objective])).digest('hex').slice(0,32)
  const path=join(dir,key+'.json')
  writeFileSync(path+'.attempt',JSON.stringify({requestSeq:1}))
  assert.match(close(),/already dispatched/)
  await denied()
  add('user/message',{source:{kind:'goal'},content:'重试 Codex 验收'})
  assert.match(close(),/already dispatched/)
  add('user/message',{source:{kind:'user'},content:'重试 Codex 验收'})
  assert.match(close(),/already dispatched/)
  add('user/message',{source:{kind:'user'},content:'retry Codex acceptance'})
  assert.match(close(),/already dispatched/)
  // A compacted/forked session may have lost the original goal/change.
  const history=events.splice(0)
  add('user/message',{source:{kind:'user'},content:'resume'})
  add('goal/change',{goal:{...goal,revision:5,objective:'repair'}})
  assert.match(close({revision:5}),/already dispatched/)
  add('goal/change',{goal:{...goal,id:'goal-independent'}})
  assert.match(close({goal_id:'goal-independent'}),/consult_task/)
  events.splice(0,events.length,...history)
  assert.match(close(),/already dispatched/)
  writeFileSync(path,JSON.stringify({goalRevision:1,acceptanceSurface:'browser',id:'prior',codexThreadId:'thread',reviewStatus:'incomplete',pending:['test'],sources:[]}))
  assert.match(close(),/already dispatched/)
  await denied({advisorRoute:'review',scope:'general',recheckOf:'prior',subjectPaths:['demo.html']})
  add('goal/change',{goal:{...goal,revision:2,objective:'revised'}})
  assert.match(close({revision:2}),/already dispatched/)
  await denied()
  add('goal/change',{goal})
  const sources=[{path:'demo.html',sha256:createHash('sha256').update('demo').digest('hex')}]
  writeFileSync(path,JSON.stringify({goalRevision:1,acceptanceSurface:'browser',id:'ok',codexThreadId:'thread',reviewStatus:'no-findings',pending:[],sources,uiEvidence:[{surface:'browser',action:'click',before:'a',after:'b'}]}))
  assert.equal(close(),undefined)
  await denied()
  // Replay acceptance against real workspace state, never against retired tickets.
  session.header.agentPreset='wish-teams'
  installWish({agents,tools,effect,systemPrompt:{context(){}},on(){}})
  assert.ok(!defs.has('wish_dispatch'))
  state.tasks[0].status='in_progress'
  save()
  assert.match(close(),/Resolve open/)
  state.tasks[0].status='completed'
  save()
  assert.match(close(),/already dispatched/,'old receipt has no team revision')
  const wishRevision=teamRevision(session)
  const valid={goalRevision:1,acceptanceSurface:'browser',id:'ok',codexThreadId:'thread',reviewStatus:'no-findings',pending:[],sources,wishRevision,uiEvidence:[{surface:'browser',action:'click',before:'a',after:'b'}]}
  for(const stale of [{wishRevision:'prior'},{uiEvidence:[]},{pending:['missing evidence']},{reviewStatus:'findings'}]){
    writeFileSync(path,JSON.stringify({...valid,...stale}))
    assert.match(close(),/already dispatched/)
  }
  writeFileSync(path,JSON.stringify(valid))
  assert.equal(close(),undefined)
  writeFileSync(join(home,'demo.html'),'changed')
  assert.match(close(),/already dispatched/)
  session.header.agentPreset='ptc'
  assert.match(close(),/already dispatched/)
  await denied()
  add('goal/change',{operation:'pause',goal:{...goal,phase:'paused'}})
  for(const hook of hooks)hook(session,events.at(-1))
  assert.deepEqual(stopped,[['review-r48a-id','ancestor',exec.agent]])
  add('goal/change',{operation:'clear',cleared:true})
  for(const hook of hooks)hook(session,events.at(-1))
  assert.equal(stopped.length,1)
  await denied()
 }finally{
  for(const off of cleanup.reverse())off()
  if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old
  rmSync(home,{recursive:true,force:true})
 }
})

test('a cancelled reviewer alone cannot restart a cleared Goal or suppress real input',async()=>{
 const {stoppedReviewWake,reviewAssignment}=await import('../lib/autopilot.js')
 const row={childId:'review-id',name:'review-r49b',label:'确认审查 PR #83 第二个提交'}
 assert.ok(reviewAssignment({label:row.label}))
 const change={type:'goal/change',data:{operation:'clear'}}
 const session={snapshotEvents:()=>[{type:'subagent/catalog',data:row},change]}
 const notice={source:{kind:'subagent-settled',stopReason:'aborted',senderSessionId:row.childId}}
 assert.ok(stoppedReviewWake(session,1,[notice]))
 assert.ok(!stoppedReviewWake(session,1,[notice,{source:{kind:'user'}}]))
 assert.ok(!stoppedReviewWake(session,2,[notice]))
 assert.ok(!stoppedReviewWake(session,1,[{source:{...notice.source,stopReason:'completed'}}]))
 assert.ok(!stoppedReviewWake(session,1,[{source:{...notice.source,senderSessionId:'other'}}]))
 change.data.goal={phase:'active'}
 assert.ok(!stoppedReviewWake(session,1,[notice]))
})
