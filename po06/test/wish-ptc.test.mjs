import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Board,rolePrompt,installWishPTC} from '../lib/wish-ptc.js'

const turn=()=>new Promise(r=>setImmediate(r))
function harness(t){
 const home=mkdtempSync(join(tmpdir(),'wish-ptc-'))
 t.after(()=>rmSync(home,{recursive:true,force:true}))
 const events=[{type:'user/message',seq:1,data:{source:{kind:'user'},content:'请修复本地保存'}}]
 const parent={id:'parent',session:{id:'parent',header:{agentPreset:'wish-ptc'},snapshotEvents:()=>events}}
 const calls=[],messages=[],stops=[]
 const api={async startActivation(spec){calls.push(spec);return {childId:spec.childId}},async sendMessage(...args){messages.push(args)},async interrupt(id){stops.push(id)}}
 const load=()=>new Board({parent,home,api,config:{}})
 return {home,load,api,parent,events,calls,messages,stops}
}
const job=(topic,role='build',task='核对保存逻辑')=>({topic,role,task})
const end=(id,text='已完成实测')=>({type:'user/message',data:{source:{kind:'subagent-settled',stopReason:'completed',senderSessionId:id},content:[{type:'text',text}]}})
test('native SuperAgent ticket lifecycle, no polling, durable dedup and continuation',async t=>{
 const h=harness(t), b=h.load()
 const first=b.dispatch(job('save'));await turn()
 assert.ok(first.ticket)
 assert.equal(h.calls.length,1)
 assert.equal(h.calls[0].agentOptions.model,'glm-5.4[1m]')
 assert.equal(h.calls[0].delivery,'parent')
 assert.match(h.calls[0].prompt[0].text,/请修复本地保存/)
 assert.equal(b.dispatch(job('save')).reused,true)
 assert.equal(b.dispatch(job('save','build','接着检查')).accepted,false)
 b.observe(end(h.calls[0].childId));await turn()
 assert.equal(b.list()[0].state,'ready')
 const next=h.load()
 assert.equal(next.dispatch(job('save')).reused,true)
 h.events.push({type:'user/message',seq:2,data:{source:{kind:'user'},content:'再测一下崩溃恢复'}})
 assert.equal(next.dispatch(job('save','build','核对恢复')).ticket,first.ticket)
 await turn()
 assert.equal(h.messages.length,1)
 assert.equal(h.messages[0][1],h.calls[0].childId)
 assert.equal(h.calls.length,1)
})
test('one writer per session, two scouts, recovery requires evidence, no silent paid retries',async t=>{
 const h=harness(t), b=h.load()
 assert.throws(()=>b.dispatch(job('hard','recover')),/evidence/)
 for(const spec of [job('one'),job('two'),job('a','scout'),job('b','scout'),job('c','scout')]) b.dispatch(spec)
 await turn()
 assert.equal(h.calls.length,3)
 assert.equal(h.calls[1].agentOptions.model,'deepseek-v4.1-flash')
 assert.equal(b.list().filter(x=>x.state==='queued').length,2)
 b.observe(end(h.calls[0].childId,'BLOCKED: test.py failed: expected 1, got 0'))
 await turn()
 assert.equal(h.calls.length,4)
 const blocked=b.list().find(x=>x.state==='blocked')
 b.dispatch({...job('hard','recover'),evidence:blocked.ticket})
 b.observe(end(h.calls[3].childId));await turn()
 assert.equal(h.calls[4].agentOptions.model,'MiniMax-M4')
 assert.match(h.calls[4].prompt[0].text,/expected 1, got 0/)
 assert.ok(b.busy())
})
test('Poteto prompts are specific to role and keep acceptance out of the worker',()=>{
 assert.match(rolePrompt('scout'),/top professional/)
 assert.match(rolePrompt('build'),/reproduce the bug before touching the code/i)
 assert.match(rolePrompt('recover'),/Test it before the next fix/)
 assert.doesNotMatch(rolePrompt('scout'),/before the next fix/)
})
test('surface startup failure, allow explicit follow-up and ignore stale settlements',async t=>{
 const h=harness(t), b=h.load(), start=h.api.startActivation
 h.api.startActivation=async()=>{throw Error('provider missing')}
 const failed=await b.submit(job('save'))
 assert.equal(failed.state,'failed')
 assert.match(failed.report,/provider missing/)
 assert.equal((await b.submit(job('save'))).reused,true)
 assert.throws(()=>b.dispatch({...job('try','recover'),evidence:failed.ticket}),/evidence/)
 h.api.startActivation=start
 const retry=await b.submit(job('save','build','新的输入'))
 assert.equal(retry.state,'running')
 assert.equal(retry.ticket,failed.ticket)
 b.observe({...end(h.calls[0].childId),seq:1})
 assert.ok(b.busy())
 b.observe({...end(h.calls[0].childId,'BLOCKED tests failed'),seq:3})
 assert.equal(b.list()[0].state,'blocked')
 assert.equal((await b.submit(job('save','build','改用离线测试'))).state,'running')
 assert.equal(h.messages.length,1)
})
test('pausing the Goal stops queued and active work. Resuming can reuse the topic safely',async t=>{
 const h=harness(t),b=h.load()
 const change=phase=>{const e={type:'goal/change',seq:h.events.length+1,data:{goal:{phase,id:'g',revision:1,objective:'目标'}}};h.events.push(e);b.observe(e)}
 change('active')
 const a=await b.submit(job('save'))
 await b.submit(job('pending'))
 change('paused')
 assert.equal(b.busy(),false)
 assert.deepEqual(h.stops,[h.calls[0].childId])
 change('active')
 const resumed=await b.submit(job('save'))
 assert.notEqual(resumed.ticket,a.ticket)
 assert.equal(h.calls.length,2)
})
test('only the assigned worker sees its relevant method',async t=>{
 const h=harness(t), b=h.load()
 assert.throws(()=>b.dispatch({...job('fix'),focus:'background'}),/does not match/)
 await b.submit({...job('fix'),focus:'migration'})
 await b.submit({...job('lookup','scout'),focus:'background'})
 assert.match(h.calls[0].prompt[0].text,/break the migration/)
 assert.doesNotMatch(h.calls[1].prompt[0].text,/break the migration/)
 assert.match(h.calls[1].prompt[0].text,/Cite what the authors wrote/)
})
test('Wish tools are scoped. Router and scout cannot write or delegate via other tools',async t=>{
 const h=harness(t), hooks={}, defs=new Map()
 let guard,context,preset
 const scope={agents:new Map([['parent',h.parent]]),subagents:h.api,
  tools:{guard:f=>{guard=f},register:(def,opt)=>defs.set(def.name,{def,...opt})},
  systemPrompt:{context:opt=>{context=opt.text}},effect(){},on:(name,f)=>{hooks[name]=f}}
 installWishPTC({effect(){},inject:(deps,f)=>f(scope)},{config:{},home:h.home,preset:()=>preset,remember:(_,v)=>{preset=v}})
 const main={agent:h.parent},regular={agent:{session:{header:{agentPreset:'ptc'}}}}
 const scout={agent:{session:{id:'session-wptc-scout-123',header:{origin:'subagent'}}}}
 assert.equal(context(regular),'')
 assert.match(context(main),/wish_dispatch/)
 assert.ok(defs.get('wish_dispatch').when(main))
 assert.ok(!defs.get('wish_dispatch').when(regular))
 assert.equal(guard({...regular,name:'bash'}),undefined)
 for(const exec of [main,scout])for(const name of ['bash','subagent','write','send_message'])assert.ok(guard({...exec,name}))
 assert.equal(guard({...scout,name:'read'}),undefined)
 assert.ok(guard({...main,name:'consult_task',arguments:{advisorRoute:'default'}}))
 const res=await defs.get('wish_dispatch').def.execute(job('save'),main)
 assert.equal(res.state,'running')
 assert.match(guard({...main,name:'update_goal',arguments:{action:'complete'}}),/outstanding/)
 assert.ok(guard({...main,name:'consult_task',arguments:{advisorRoute:'review',scope:'general'}}))
 h.events.push({...end(h.calls[0].childId),seq:2})
 hooks['session/event'](h.parent.session,h.events.at(-1))
 assert.equal(guard({...main,name:'update_goal',arguments:{action:'complete'}}),undefined)
})
