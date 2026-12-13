import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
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
 const ctx={effect,get:k=>k==='tools'?tools:null,inject(names,cb){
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
  session.header.agentPreset='ptc'
  assert.match(close(),/consult_task/)
  add('turn/end');await denied()
  assert.match(close(),/consult_task/)
  add('goal/change',{goal:{...goal,revision:2}});await denied()
  add('goal/change',{goal})
  assert.match(close(),/consult_task/)
  const result=await consult()
  assert.match(result.reason,/codex-review-absolute-binary-required/,JSON.stringify(result).slice(0,300))
  await denied()
  assert.match(close(),/consult_task/)
  add('goal/change',{goal:{...goal,phase:'paused'}})
  await denied()
 }finally{
  for(const off of cleanup.reverse())off()
  if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old
  rmSync(home,{recursive:true,force:true})
 }
})
