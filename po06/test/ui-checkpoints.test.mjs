import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpointCandidate,createCheckpointObserver} from '../lib/ui-checkpoints.js'
import {runIndependentProbe} from '../lib/advisor-investigation.js'
const change=(id,phase='active',objective='桌面点击设置按钮')=>({seq:1,type:'goal/change',data:{goal:{id,revision:1,phase,objective}}})
const handoff={seq:4,type:'subagent/catalog',data:{name:'review-r48a'}}
const shot={seq:2,type:'tool/ptc-dispatch',data:{name:'read_image',arguments:{path:'app.png'}}}
test('scope UI signals to an active UI Goal and require an actual handoff',()=>{
 assert.equal(checkpointCandidate([change('a'),shot]),null)
 assert.equal(checkpointCandidate([change('a'),shot,handoff]).marker,2)
 for(const g of [change('b','paused'),change('c','active','Compile CLI on Windows')])assert.equal(checkpointCandidate([g,shot,handoff]),null)
 assert.equal(checkpointCandidate([change('a'),shot,handoff,change('b')]),null)
 assert.equal(checkpointCandidate([change('a'),shot,handoff,{...shot,seq:5}]),null)
 assert.equal(checkpointCandidate([change('a','active','做一个网页，包含登录按钮'),handoff]).surface,'browser')
})
test('catch up an active session once, coalesce handoffs and never claim final review',async()=>{
 const events=[change('a'),shot,handoff],session={id:'sid',snapshotEvents:()=>events},calls=[]
 const observer=createCheckpointObserver({eligible:()=>true,run:async(s,c)=>{calls.push(c);return {ok:true,reviewReceipt:'scoped'}},log:()=>{},now:()=>90000})
 const end={type:'step/end'}
 observer.observe(session,end);observer.observe(session,end)
 await new Promise(resolve=>setImmediate(resolve))
 events.push({...handoff,seq:6})
 observer.observe(session,end)
 assert.equal(calls.length,1)
 assert.equal(calls[0].marker,2)
 observer.dispose()
})
test('reject invalid or ambiguous sequences before launch',async()=>{
 const a={tool:'click',arguments:{name:'ok'}}
 for(const extra of [{uiActions:[]},{uiActions:[a],uiAction:a},{uiActions:Array(5).fill(a)},{uiActions:[null]}]){
 const r=await runIndependentProbe({depth:'full',enabled:true,root:'/tmp'}, {description:'x',script:'true',surface:'browser',...extra})
 assert.equal(r.ok,false)
 }
})
test('publish only on the same goal revision and never treat old todo snapshots as handoffs',async()=>{
 const {checkpointNotice}=await import('../lib/ui-checkpoints.js')
 const done={seq:2,type:'todo/write',data:{todos:[{content:'完成首启界面',status:'completed'}]}}
 const events=[change('a'),done,{...shot,seq:3},{...done,seq:4}]
 assert.equal(checkpointCandidate(events),null)
 const current=checkpointCandidate([...events,{...handoff,seq:5}])
 const receipt={id:'one',reviewStatus:'incomplete',pending:['blocked'],summary:'partial',goalRevision:1}
 const note=checkpointNotice(events,current,receipt)
 assert.match(note,/blocked/)
 assert.equal(checkpointNotice([...events,change('a','paused')],current,receipt),null)
 assert.equal(checkpointNotice([...events,change('b')],current,receipt),null)
 assert.equal(checkpointNotice([...events,{type:'user/message',data:{source:{kind:'plugin:@dsh-external/dsh-wish-specializer',summary:'UI checkpoint · one'}}}],current,receipt),null)
})
