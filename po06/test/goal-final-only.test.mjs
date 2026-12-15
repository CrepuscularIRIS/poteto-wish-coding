import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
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
 const cleanup=[],defs=new Map(),guards=[],listeners=[]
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
   if(names.includes('tools')&&names.includes('llm'))cb({effect,tools,llm:{},on:(name,fn)=>{listeners.push(name);return ()=>{}}})
 }}
 try{
  writeFileSync(join(home,'po06.json'),JSON.stringify({settingsVersion:1,enabled:true,rollout:{mode:'all'},advisor:true,readTools:true}))
  const mod=await import('../lib/index.js?final-only')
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
  assert.match(close(),/consult_task/)
  writeFileSync(path+'.attempt-'+events.length,'{}')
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
  // Repeat the positive and stale paths with a real Wish board in this temporary home.
  session.header.agentPreset='wish-ptc'
  const wishHooks={}
  let childId
  installWish({agents,tools,effect,systemPrompt:{context(){}},on:(name,fn)=>{wishHooks[name]=fn},
    subagents:{async startActivation(spec){childId=spec.childId}}})
  exec.agent.id=session.id
  const dispatch=defs.get('wish_dispatch')
  const started=await dispatch.execute({topic:'demo',role:'build',task:'test demo'},exec)
  assert.equal(started.state,'running')
  assert.match(close(),/outstanding/)
  add('user/message',{source:{kind:'subagent-settled',senderSessionId:childId,stopReason:'completed'},content:[{type:'text',text:'tested'}]})
  wishHooks['session/event'](session,events.at(-1))
  const tickets=(await defs.get('wish_tasks').execute({},exec)).tickets
  assert.equal(tickets[0].state,'ready')
  assert.match(close(),/already dispatched/,'old receipt has no ticket revision')
  const wishRevision=createHash('sha256').update(JSON.stringify([tickets])).digest('hex').slice(0,32)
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
