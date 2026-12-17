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
test('one writer per session, three scouts, recovery requires evidence, no silent paid retries',async t=>{
 const h=harness(t), b=h.load()
 assert.throws(()=>b.dispatch(job('hard','recover')),/evidence/)
 for(const spec of [job('one'),job('two'),job('a','scout'),job('b','scout'),job('c','scout')]) b.dispatch(spec)
 await turn()
 assert.equal(h.calls.length,4)
 assert.equal(h.calls[1].agentOptions.model,'deepseek-v4.1-flash')
 assert.equal(b.list().filter(x=>x.state==='queued').length,1)
 b.observe(end(h.calls[0].childId,'BLOCKED: test.py failed: expected 1, got 0'))
 await turn()
 assert.equal(h.calls.length,5)
 const blocked=b.list().find(x=>x.state==='blocked')
 b.dispatch({...job('hard','recover'),evidence:blocked.ticket})
 b.observe(end(h.calls[4].childId));await turn()
 // Recovery now competes only for read slots.
 b.observe(end(h.calls[1].childId));await turn()
 b.observe(end(h.calls[2].childId));await turn()
 assert.equal(h.calls[5].agentOptions.model,'deepseek-v4.1-flash')
 assert.match(h.calls[5].prompt[0].text,/expected 1, got 0/)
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
 h.events.push({type:'user/message',seq:2,data:{source:{kind:'user'},content:'重试'}})
 h.api.startActivation=start
 const retry=await b.submit(job('save','build','新的输入'))
 assert.equal(retry.state,'running')
 assert.equal(retry.ticket,failed.ticket)
 b.observe({...end(h.calls[0].childId),seq:1})
 assert.ok(b.busy())
 b.observe({...end(h.calls[0].childId,'BLOCKED tests failed'),seq:3})
 assert.equal(b.list()[0].state,'blocked')
 h.events.push({type:'user/message',seq:4,data:{source:{kind:'user'},content:'换方法'}})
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
 assert.ok(guard({...scout,name:'read'}),'unowned child has no access')
 for(const name of ['run_code','read','glob','grep','ptc','execute','mcp__blender','web_search'])assert.ok(guard({...main,name}))
 const owned=await defs.get('wish_dispatch').def.execute(job('lookup','scout'),main)
 const actual={agent:{session:{id:h.calls[0].childId,header:{parentSession:'parent'}}}}
 assert.equal(guard({...actual,name:'read'}),undefined)
 for(const name of ['ops_glob','ops_grep','ops_inspect_local_file']){
  assert.equal(guard({...actual,name}),undefined)
  assert.ok(guard({...main,name}))
 }
 for(const name of ['bash','ops_write_file','ops_discover_tools','ops_replace','ops_execute'])assert.ok(guard({...actual,name}))
 hooks['session/event'](h.parent.session,{...end(h.calls[0].childId),seq:2})
 assert.ok(guard({...actual,name:'read'}))
 assert.equal(owned.state,'running')
 const check=v=>assert.deepEqual(v,JSON.parse(JSON.stringify(v)))
 check(owned)
 check(await defs.get('wish_tasks').def.execute({},main))
 const batch=await defs.get('wish_dispatch').def.execute({items:[job('lookup','scout')]},main)
 check(batch)
 assert.equal(batch.tickets[0].ticket,owned.ticket)
 assert.ok(guard({...main,name:'consult_task',arguments:{advisorRoute:'default'}}))
 const res=await defs.get('wish_dispatch').def.execute(job('save'),main)
 assert.equal(res.state,'running')
 assert.match(guard({...main,name:'update_goal',arguments:{action:'complete'}}),/outstanding/)
 assert.ok(guard({...main,name:'consult_task',arguments:{advisorRoute:'review',scope:'general'}}))
 h.events.push({...end(h.calls[1].childId),seq:3})
 hooks['session/event'](h.parent.session,h.events.at(-1))
 assert.equal(guard({...main,name:'update_goal',arguments:{action:'complete'}}),undefined)
})

test('one message, two wishes, replay, live amendment and selective stop',async t=>{
 const h=harness(t),b=h.load()
 h.events[0].data.content='修保存；优化导出'
 const a={...job('save'),quote:'修保存'}, c={...job('export'),quote:'优化导出'}
 const first=await b.route({items:[a,c]})
 assert.deepEqual(first.map(x=>x.state),['running','queued'])
 assert.doesNotMatch(h.calls[0].prompt[0].text,/优化导出/)
 assert.throws(()=>b.dispatch({...a,quote:'不存在'}),/quote/)
 const replay=await b.route({items:[{...a,task:'不同表述'},c]})
 assert.deepEqual(replay.map(x=>x.ticket),first.map(x=>x.ticket))
 h.events.push({type:'user/message',seq:2,data:{source:{kind:'user'},content:'停止导出，保存还要离线可用'}})
 await b.route({items:[{...a,quote:'保存还要离线可用'},{stop:first[1].ticket}]})
 assert.equal(h.messages.length,1)
 assert.match(h.messages[0][2][0].text,/离线可用/)
 assert.equal(b.list()[1].state,'stopped')
 b.observe(end(h.calls[0].childId))
 assert.equal(h.calls.length,1)
 assert.equal(h.load().list()[0].state,'ready')
})

test('recovery is read-only, new modeling has no prerequisite, terminal results cannot authorize edits',async t=>{
 const h=harness(t),b=h.load()
 const r=await b.submit(job('asset','model','制作几何模型'))
 assert.equal(h.calls[0].agentOptions.model,'MiniMax-M4')
 assert.equal(b.permit(h.calls[0].childId,'bash'),false)
 assert.equal(b.permit(h.calls[0].childId,'wish_asset'),true)
 b.stop(b.rows.get(r.ticket))
 assert.equal(b.permit(h.calls[0].childId,'wish_asset'),false)
 const a=await b.submit(job('restore'))
 b.observe(end(h.calls[1].childId,'BLOCKED: evidence'))
 assert.match(b.closeProblem(),/blocked/)
 await b.submit({...job('detect','recover'),evidence:a.ticket})
 assert.equal(b.permit(h.calls[2].childId,'write'),false)
 assert.equal(b.permit(h.calls[2].childId,'bash'),false)
})

test('one bounded DS lookup directly to its worker, never via the router or across revisions',async t=>{
 const h=harness(t),b=h.load()
 let done
 const start=h.api.startActivation
 h.api.startActivation=async spec=>({...await start(spec),result:new Promise(r=>{done=r})})
 const a=await b.submit(job('save')),row=b.rows.get(a.ticket)
 const args={question:'which file?',focus:'background'}
 const r=await b.research(row,args)
 assert.equal(r.state,'running')
 assert.equal((await b.research(row,args)).id,r.id)
 await turn()
 assert.equal(h.calls.length,2)
 assert.equal(h.calls[1].delivery,'caller')
 assert.equal(h.calls[1].agentOptions.model,'deepseek-v4.1-flash')
 done({stopReason:'completed',output:[{type:'text',text:'file.ts:3'}]})
 await turn()
 assert.deepEqual(b.takeNotes('parent'),[])
 assert.deepEqual(b.takeNotes(row.childId),['file.ts:3'])
 assert.deepEqual(b.takeNotes(row.childId),[])
 await b.research(row,{question:'what next?'})
 await turn()
 b.stop(row)
 done({stopReason:'completed',output:[{type:'text',text:'late result'}]})
 await turn()
 assert.deepEqual(b.takeNotes(row.childId),[])
})

test('DS local aliases stay read-only, public research stays isolated, unavailable is not evidence',async t=>{
 const h=harness(t),b=h.load()
 h.api.startActivation=async spec=>{h.calls.push(spec);return {result:Promise.resolve({stopReason:'completed',output:[{type:'text',text:'**BLOCKED** no source'}]})}}
 const a=await b.submit(job('save')),row=b.rows.get(a.ticket)
 for(const focus of ['background','github']){
  const args={question:'check '+focus,focus}
  const start=b.research(row,args)
  await start
  const child=h.calls.at(-1).childId
  const result=await b.research(row,{...args,wait:true})
  assert.equal(result.state,'failed')
  assert.match(result.text,/BLOCKED/)
  assert.equal(b.permit(child,'ops_glob'),false)
  assert.deepEqual(b.takeNotes(row.childId),[])
 }
 await b.submit({...job('public','scout'),focus:'github'})
 const id=h.calls.at(-1).childId
 assert.equal(b.permit(id,'github_search'),true)
 for(const name of ['read','ops_glob','ops_grep','ops_inspect_local_file','ops_write_file'])assert.equal(b.permit(id,name),false)
})

test('an assigned lookup must be delivered before GLM can finish, even on an optimistic report',async t=>{
 for(const mode of ['pending','unread','failed','different','prestep','wait']){
  const h=harness(t),b=h.load()
  let deliver
  h.api.startActivation=async spec=>{h.calls.push(spec);return {result:new Promise(resolve=>{deliver=text=>resolve({stopReason:'completed',output:[{type:'text',text}]})})}}
  const a=await b.submit({...job('save'),lookup:'check field',lookupFocus:'background'})
  const row=b.rows.get(a.ticket)
  await turn()
  if(mode!=='pending')deliver(mode==='failed'?'BLOCKED missing':'file.js:8')
  await turn()
  if(mode==='prestep')assert.deepEqual(b.takeNotes(row.childId),['file.js:8'])
  if(mode==='different'){
   await b.research(row,{question:'another question'})
   deliver('another file')
   await b.research(row,{question:'another question',wait:true})
  }
  if(['wait','failed'].includes(mode))await b.research(row,{question:'check  field',wait:true})
  b.observe({...end(row.childId),seq:3})
  const success=['wait','prestep'].includes(mode)
  assert.equal(row.state,success?'ready':'blocked',mode)
  assert.equal(!!b.closeProblem(),!success,mode)
  assert.equal(!!h.load().closeProblem(),!success,mode)
 }
})

test('Poteto source index keeps 22 entries and both supplements, selected by task',async()=>{
 const {readFileSync}=await import('node:fs')
 const catalog=JSON.parse(readFileSync(new URL('../lib/poteto.json',import.meta.url)))
 assert.deepEqual(Object.keys(catalog).sort(),[...Array.from({length:22},(_,i)=>String(i+1)),'13+','16+'].sort())
 for(const item of Object.values(catalog)){
  assert.ok(item.source.startsWith('https://'))
  assert.ok(rolePrompt(item.role,item.focus).includes(item.quote),item.quote)
 }
 assert.match(rolePrompt('router'),/ask_user_question/)
 assert.doesNotMatch(rolePrompt('router'),/delete half|property test/)
 assert.doesNotMatch(rolePrompt('build','performance'),/delete half/)
 assert.doesNotMatch(rolePrompt('scout','github'),/copy this post/)
})

test('a real answer resumes just its blocked topic once, including replies after a timed wait',async t=>{
 for(const delayed of [true,false]){
  const h=harness(t),b=h.load(),a=await b.submit(job('save'))
  b.observe({...end(h.calls[0].childId,'BLOCKED: 保存格式？'),seq:2})
  const call={type:'tool/call',seq:3,data:{name:'ask_user_question',callId:'q',arguments:JSON.stringify({questions:[{id:'save',question:'保存格式？'}]})}}
  const reply=selected=>[{type:'text',text:JSON.stringify({answers:[{id:'save',selected}]})}]
  const answer=selected=>delayed?{type:'user/message',seq:5,data:{source:{kind:'user-question-reply',callId:'q',outcome:'answered'},content:reply(selected)}}:
   {type:'tool/result',seq:4,data:{message:{toolCallId:'q',content:reply(selected)}}}
  h.events.push(call,answer([]))
  await assert.rejects(b.submit(job('save')),/No decision/)
  h.events.pop();h.events.push(answer(['CSV']))
  const result=await b.submit(job('save'))
  assert.equal(result.ticket,a.ticket)
  assert.equal(result.state,'running')
  assert.match(JSON.stringify(h.messages),/CSV/)
  assert.equal(h.messages.length,1)
  assert.ok((await b.submit(job('save'))).reused)
  assert.equal(h.messages.length,1)
  assert.doesNotMatch(JSON.stringify(b.panel()),/callId|controller/)
  assert.equal(b.panel()[0].topic,'save')
 }
})

test('native pending card gates its topic and Goal only, including an early dispatch',async t=>{
 const h=harness(t),b=h.load()
 h.events.push({type:'tool/call',seq:2,data:{name:'ask_user_question',callId:'qa',arguments:JSON.stringify({questions:[{id:'save'}]})}},
  {type:'tool/result',seq:3,data:{message:{toolCallId:'qa',content:[{type:'text',text:'{"pending":true}'}]}}})
 assert.throws(()=>b.dispatch(job('save')),/No decision/)
 assert.match(b.closeProblem(),/pending/)
 assert.equal(h.calls.length,0)
 await b.submit(job('other','scout'))
 assert.equal(h.calls.length,1)
})

test('late decisions use the originating request even when another wish arrived',async t=>{
 const h=harness(t),b=h.load()
 h.events.push({type:'tool/call',seq:2,data:{name:'ask_user_question',callId:'q1',arguments:{questions:[{id:'save'}]}}},
  {type:'user/message',seq:3,data:{source:{kind:'user'},content:'另一个独立的需求'}},
  {type:'user/message',seq:4,data:{source:{kind:'user-question-reply',callId:'q1',outcome:'answered'},
    content:JSON.stringify({answers:[{id:'save',custom:'TSV'}]})}})
 const a=await b.submit(job('save'))
 assert.match(b.rows.get(a.ticket).request,/请修复本地保存.*TSV/s)
 assert.doesNotMatch(b.rows.get(a.ticket).request,/独立的需求/)
})

test('two disjoint writers, read-only experiments, strict ownership and default serialization',async t=>{
 const h=harness(t),b=h.load()
 h.parent.session.header.cwd=h.home
 const a=await b.submit({...job('engine'),writeRoot:'src'})
 const d=await b.submit({...job('ui','develop'),writeRoot:'web'})
 assert.equal(d.state,'running')
 assert.equal(h.calls[1].agentOptions.reasoningEffort,'high')
 assert.equal(h.calls[1].agentOptions.model,'deepseek-v4.1-flash')
 assert.equal((await b.submit({...job('dup'),writeRoot:'web/pages'})).state,'queued')
 assert.equal((await b.submit(job('global'))).state,'queued')
 const ds=h.calls[1].childId
 assert.equal(b.permit(ds,'write',{file_path:'web/pages/home.js'}),true)
 for(const file_path of ['../x','web/../src/a','website/home','/tmp/out','.git/config']){
  assert.equal(b.permit(ds,'edit',{file_path}),false,file_path)
 }
 const {symlinkSync}=await import('node:fs')
 symlinkSync('/tmp',join(h.home,'web'))
 assert.equal(b.permit(ds,'write',{file_path:'web/escape'}),false)
 assert.throws(()=>b.dispatch({...job('escape'),writeRoot:'../out'}),/writeRoot/)
 assert.equal(b.permit(ds,'bash',{command:'touch src/escape'}),false)
 assert.equal(b.permit(ds,'apply_patch'),false)
 const investigation=await b.submit(job('probe','investigate'))
 assert.equal(investigation.state,'running')
 const probe=h.calls[2].childId
 assert.equal(b.permit(probe,'wish_test'),true)
 for(const tool of ['write','bash','edit','wish_issue','subagent'])assert.equal(b.permit(probe,tool),false)
 b.observe(end(b.rows.get(a.ticket).childId))
 assert.equal(h.calls.length,3)
 b.observe(end(ds))
 assert.equal(h.calls.length,4)
})
test('a matching in-flight ordinary wish can enter a Goal without another launch',async t=>{
 const h=harness(t),b=h.load(),first=await b.submit(job('backup'))
 h.events.push({type:'user/message',seq:2,data:{source:{kind:'user'},content:'放到 data'}},
  {type:'goal/change',seq:3,data:{goal:{phase:'active',id:'new',revision:1,objective:'完成备份'}}})
 b.observe(h.events.at(-1))
 const next=await b.submit(job('backup','build','继续已有备份'))
 assert.equal(next.ticket,first.ticket)
 assert.equal(h.calls.length,1)
 assert.equal(h.messages.length,1)
 assert.equal(b.list()[0].goalId,'new')
 assert.equal(h.load().dispatch(job('backup')).reused,true)
 assert.equal(b.list().length,1)
 b.observe({...end(h.calls[0].childId),seq:4})
 assert.equal(b.closeProblem(),undefined)
})
test('running owner gets one scoped Flash intervention per failure and a DS repro without a Goal',async t=>{
 const h=harness(t),b=h.load(),a=await b.submit(job('engine')),row=b.rows.get(a.ticket)
 const problem={reason:'repeated_failure',evidence:'test save expected 3 got 1',attempts:['reorder writes','flush cache']}
 assert.throws(()=>b.issue(row,{...problem,attempts:['one']}),/two/)
 const first=b.issue(row,problem)
 assert.equal(b.issue(row,{...problem,evidence:' test  save expected 3 got 1 '}).ticket,first.ticket)
 assert.equal(h.calls.length,2)
 assert.equal(h.calls[1].agentOptions.model,'deepseek-v4.1-flash')
 assert.equal(h.calls[1].maxDepth,1)
 assert.match(h.calls[1].prompt[0].text,/flush cache/)
 assert.equal(b.permit(h.calls[1].childId,'edit'),false)
 b.observe({...end(h.calls[1].childId,'检查写入顺序'),seq:2})
 assert.match(b.takeNotes(row.childId).join(''),/检查写入顺序/)
 assert.deepEqual(b.takeNotes(row.childId),[])
 const resumed=h.load();assert.equal(resumed.issue(resumed.rows.get(a.ticket),problem).ticket,first.ticket)
 const test=b.issue(row,{reason:'reproduce',evidence:'reopen v1 fixture fails'})
 assert.equal(b.rows.get(test.ticket).role,'investigate')
 assert.equal(h.calls[2].agentOptions.reasoningEffort,'high')
 b.stop(row)
 assert.equal(b.rows.get(test.ticket).state,'stopped')
 assert.equal(b.permit(h.calls[2].childId,'wish_test'),false)
})

test('automatic correction requires two edits and two matching failures, followed by actual successful recheck',async t=>{
 for(const passing of [true,false]){
  const h=harness(t),b=h.load(),a=await b.submit(job('engine')),row=b.rows.get(a.ticket)
  const history=[],session={id:row.childId,snapshotEvents:()=>history}
  function event(name,command,text,isError=false){
   const callId=String(history.length+1)
   history.push({type:'tool/call',data:{callId,name,arguments:JSON.stringify({command,file_path:'src/x.js'})}})
   b.observeWorker(session,{seq:history.length,type:'tool/result',data:{message:{toolCallId:callId,isError,content:[{type:'text',text}]}}})
  }
  const fail=()=>event('bash','npm test','AssertionError: got 2 instead of 3',true)
  event('write','','saved');fail();fail()
  await turn()
  assert.equal(h.calls.length,1)
  event('edit','','saved');fail()
  await turn()
  assert.equal(h.calls.length,2)
  assert.match(b.takeNotes(row.childId)[0],/pending/)
  const ticket=b.list()[1].ticket
  const pending=b.waitFor(row,b.issue(row,{ticket}))
  b.observe({...end(h.calls[1].childId,'verify boundary'),seq:20})
  assert.equal((await pending).report,'verify boundary')
  event('edit','','saved');fail()
  await turn()
  assert.equal(h.calls.length,2)
  event('bash','other test','passed')
  if(passing)event('bash','npm test','passed')
  b.observe({...end(row.childId),seq:24})
  assert.equal(row.state,passing?'ready':'blocked')
  assert.equal(!!h.load().closeProblem(),!passing)
 }
})
test('DS can investigate alongside development, stale issue replies never cross a follow-up',async t=>{
 const h=harness(t),b=h.load()
 const a=await b.submit(job('frontend','develop')),row=b.rows.get(a.ticket)
 assert.equal(b.permit(row.childId,'bash'),false)
 assert.equal(b.permit(row.childId,'wish_research'),true)
 assert.equal(b.permit(row.childId,'read_image'),false)
 const issue=b.issue(row,{reason:'drift',evidence:'expected dark theme, screenshot is white'})
 const child=b.rows.get(issue.ticket)
 const wait=b.waitFor(row,issue)
 h.events.push({type:'user/message',seq:2,data:{source:{kind:'user'},content:'现在只要浅色'}})
 await b.submit(job('frontend','develop'))
 assert.equal((await wait).state,'cancelled')
 b.observe({...end(child.childId,'obsolete'),seq:4})
 assert.deepEqual(b.takeNotes(row.childId),[])
 assert.throws(()=>b.issue(row,{ticket:issue.ticket}),/unrelated/)
})
test('a reproduction needs an actual test and recovery cannot be duplicated under another topic',async t=>{
 const h=harness(t),b=h.load()
 const a=await b.submit(job('isolate','investigate'))
 b.observe({...end(h.calls[0].childId,'Looks good'),seq:2})
 assert.equal(b.rows.get(a.ticket).state,'blocked')
 const first=await b.submit({...job('r1','recover'),evidence:a.ticket})
 const duplicate=await b.submit({...job('r2','recover'),evidence:a.ticket})
 assert.equal(first.ticket,duplicate.ticket)
 assert.equal(h.calls.length,2)
})
test('normalize whitespace only by recovering a literal quote, preserve symbols and method isolation',async t=>{
 const h=harness(t),b=h.load()
 h.events[0].data.content='查 [a]+\n 和 x.y'
 await b.submit({...job('one','develop'),quote:'[a]+ 和 x.y',focus:'prototype'})
 assert.equal([...b.rows.values()][0].request,'[a]+\n 和 x.y')
 assert.throws(()=>b.dispatch({...job('other'),quote:'[a]+ 和 xZy'}),/quote/)
 assert.match(rolePrompt('develop','prototype'),/prototype a few options/)
 assert.match(rolePrompt('investigate'),/Write a script or test/)
 assert.doesNotMatch(rolePrompt('investigate'),/delete half/)
})

test('scoped tests run through host bash with a read-only project and fresh scratch space',async t=>{
 const {existsSync,writeFileSync}=await import('node:fs')
 if(process.platform!=='linux'||!existsSync('/usr/bin/bwrap'))return t.skip('Linux bubblewrap unavailable')
 const {spawnSync}=await import('node:child_process')
 const {testCommand}=await import('../lib/wish-scope.js')
 const h=harness(t)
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

test('one wish fans out before first activation returns and joins after successful siblings',async t=>{
 const h=harness(t)
 h.parent.session.header.cwd=h.home
 let release
 const gate=new Promise(resolve=>release=resolve)
 h.api.startActivation=async spec=>{h.calls.push(spec);if(h.calls.length===1)await gate;return {}}
 const b=h.load()
 const items=[
  {...job('core'),writeRoot:'src/core'},
  {...job('store'),writeRoot:'src/store'},
  {...job('ui','develop'),writeRoot:'web'},
  job('facts','scout'),job('baseline','verify'),
  {...job('join'),after:['core','store','ui','facts','baseline']}
 ]
 const batch=b.route({quote:'请修复本地保存',items})
 await turn()
 assert.equal(h.calls.length,5)
 assert.equal(b.list().filter(x=>x.state==='queued').length,1)
 assert.deepEqual(h.calls.map(x=>x.agentOptions.model),['glm-5.4[1m]','glm-5.4[1m]','deepseek-v4.1-flash','deepseek-v4.1-flash','deepseek-v4.1-flash'])
 assert.ok(h.calls.every(x=>x.maxDepth===1&&x.parent===h.parent))
 release()
 const results=await batch
 assert.equal(new Set(results.map(x=>x.ticket)).size,6)
 for(const x of h.calls.slice(0,4))b.observe(end(x.childId,'result '+x.label))
 assert.equal(h.calls.length,5)
 const verifier=b.rows.get(results[4].ticket)
 assert.equal(b.permit(verifier.childId,'wish_test'),true)
 for(const name of ['write','edit','wish_asset','wish_issue','bash','subagent'])assert.equal(b.permit(verifier.childId,name),false)
 verifier.testPassed=true
 b.observe(end(verifier.childId,'verified'))
 await turn()
 assert.equal(h.calls.length,6)
 assert.match(h.calls[5].prompt[0].text,/result core/)
 assert.match(h.calls[5].prompt[0].text,/verified/)
 b.observe(end(h.calls[5].childId))
 assert.equal(b.closeProblem(),undefined)
 const replay=await h.load().route({quote:'请修复本地保存',items})
 assert.ok(replay.every(r=>r.reused))
 assert.equal(h.calls.length,6)
})
test('failed tests and invalid dependency references cannot launch an integration',async t=>{
 const h=harness(t),b=h.load()
 const items=[job('checks','verify'),{...job('join'),after:['checks']}]
 const result=await b.route({quote:'保存',items})
 assert.equal(h.calls.length,1)
 b.observe(end(h.calls[0].childId,'all good'))
 assert.equal(b.rows.get(result[0].ticket).state,'blocked')
 assert.equal(b.rows.get(result[1].ticket).state,'blocked')
 assert.match(b.closeProblem(),/blocked/)
 const bad=await b.route({items:[{...job('invalid'),after:['unknown']}]})
 assert.match(bad[0].error,/after/)
 assert.equal(h.calls.length,1)
})
test('same quote, separate topics and versions are independent; exact replay still reuses',async t=>{
 const h=harness(t),b=h.load()
 const item=(topic,role='scout')=>({...job(topic,role),quote:'保存'})
 const [one,two]=await b.route({items:[item('p1'),item('p2')]})
 assert.notEqual(one.ticket,two.ticket)
 h.calls.slice().forEach(x=>b.observe(end(x.childId)))
 const build=await b.submit(item('game','build'))
 b.observe(end(h.calls.at(-1).childId,'16 screenshots'))
 const review={...item('screens','visual'),evidence:build.ticket}
 await b.submit(review)
 b.observe(end(h.calls.at(-1).childId))
 assert.equal((await b.submit(review)).reused,true)
 const next=await b.submit({...item('game','build'),stage:'p2'})
 assert.equal(next.state,'running')
 assert.equal(next.ticket,build.ticket)
 b.observe(end(b.rows.get(build.ticket).childId,'28 screenshots'))
 const current=await b.submit(review)
 assert.equal(current.state,'running')
 assert.match(h.messages.at(-1)[2][0].text,/28 screenshots/)
 assert.ok(!h.messages.at(-1)[2][0].text.includes('16 screenshots'))
 assert.equal((await b.submit(review)).reused,true)
})
test('worktree binding verifies both Git pointers and enforces absolute file ownership',async t=>{
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const h=harness(t),b=h.load()
 const main=h.parent.session.header.cwd=join(h.home,'main')
 const project=join(h.home,'linked'),admin=join(main,'repo/.git/worktrees/linked')
 mkdirSync(admin,{recursive:true});mkdirSync(project)
 writeFileSync(join(project,'.git'),'gitdir: '+admin+'\n')
 writeFileSync(join(admin,'commondir'),'../..\n')
 writeFileSync(join(admin,'gitdir'),join(project,'.git')+'\n')
 const [one,two]=await b.route({quote:'保存',workspace:project,items:[
  {...job('module'),writeRoot:'src'},
  {...job('ui','develop'),writeRoot:'web'}
 ]})
 assert.equal(one.state,'running')
 assert.equal(two.state,'running')
 const child=h.calls[0].childId
 assert.equal(b.permit(child,'edit',{file_path:'src/file'}),false)
 assert.equal(b.permit(child,'edit',{file_path:join(main,'src/file')}),false)
 assert.equal(b.permit(child,'edit',{file_path:join(project,'src/file')}),true)
 assert.equal(b.permit(child,'edit',{file_path:join(project,'web/file')}),false)
 const verifier=b.issue(b.rows.get(one.ticket),{reason:'reproduce',evidence:'failed check'})
 assert.equal(b.rows.get(verifier.ticket).workspace,project)
 writeFileSync(join(admin,'gitdir'),join(main,'.git'))
 assert.equal(b.permit(child,'edit',{file_path:join(project,'src/file')}),false)
 assert.throws(()=>b.dispatch({...job('bad'),workspace:project,writeRoot:'src'}),/worktree/)
})
test('a solo cross-module build concurrently collects local DS evidence, simple changes stay solo',async t=>{
 for(const focus of ['architecture','comments']){
  const h=harness(t),b=h.load()
  h.api.startActivation=async spec=>{h.calls.push(spec);return {result:Promise.resolve({stopReason:'completed',output:[{type:'text',text:'contract.js:1'}]})}}
  await b.route({items:[{...job('work'),focus}]})
  await turn()
  if(focus==='architecture'){
   assert.equal(h.calls.length,2)
   assert.equal(h.calls[1].agentOptions.model,'deepseek-v4.1-flash')
   assert.deepEqual(b.takeNotes(h.calls[0].childId),['contract.js:1'])
  }else assert.equal(h.calls.length,1)
 }
})
test('a stale verification cannot cover a later revision of an upstream task',async t=>{
 const h=harness(t),b=h.load()
 const items=[job('core'),{...job('verify','verify'),after:['core']}]
 const [a,c]=await b.route({quote:'保存',items})
 b.observe(end(b.rows.get(a.ticket).childId))
 await turn()
 const check=b.rows.get(c.ticket)
 check.testPassed=true
 b.observe(end(check.childId,'checked'))
 assert.equal(b.closeProblem(),undefined)
 items[0].stage='p2'
 await b.submit({...items[0],quote:'保存'})
 b.observe(end(b.rows.get(a.ticket).childId))
 assert.match(b.closeProblem(),/changed/)
 const [,updated]=await b.route({quote:'保存',items})
 assert.equal(updated.state,'running')
})
test('replaying a superseded milestone cannot return the latest report or release its dependents',async t=>{
 const h=harness(t),b=h.load(),core={...job('core'),stage:'p1'}
 await b.submit({...core,quote:'保存'})
 b.observe(end(h.calls[0].childId,'first'))
 await b.submit({...core,quote:'保存',stage:'p2'})
 b.observe(end(h.calls[0].childId,'second'))
 const [old,dependent]=await b.route({quote:'保存',items:[core,{...job('join'),after:['core']}]})
 assert.equal(old.superseded,true)
 assert.equal(old.report,undefined)
 assert.match(dependent.error,/after/)
 assert.equal(h.calls.length,1)
})
test('one batch runs four independent GLM writers and three Flash readers, then drains the queue',async t=>{
 const h=harness(t),b=h.load()
 h.parent.session.header.cwd=h.home
 const items=['core','device','signal','store','device/child','more'].map((writeRoot,i)=>({...job('piece-'+i),writeRoot}))
 items.push(job('facts','scout'),job('repro','investigate'),job('check','verify'),job('extra','verify'))
 const results=await b.route({quote:'保存',items})
 assert.deepEqual(results.map(r=>r.state),['running','running','running','running','queued','queued','running','running','running','queued'])
 assert.deepEqual(h.calls.map(x=>x.agentOptions.model),[...Array(4).fill('glm-5.4[1m]'),...Array(3).fill('deepseek-v4.1-flash')])
 assert.equal(h.calls[6].agentOptions.reasoningEffort,'high')
 assert.equal(b.permit(h.calls[6].childId,'read_image'),false)
 b.observe(end(h.calls[0].childId))
 assert.equal(b.rows.get(results[4].ticket).state,'queued')
 assert.equal(b.rows.get(results[5].ticket).state,'running')
 b.observe(end(h.calls[1].childId))
 assert.equal(b.rows.get(results[4].ticket).state,'running')
 b.observe(end(h.calls[4].childId))
 assert.equal(b.rows.get(results[9].ticket).state,'running')
 assert.ok(h.calls.every(x=>x.maxDepth===1))
})
test('Flash can own parallel prototypes, M4 remains serial, router never becomes a worker',async t=>{
 const h=harness(t),b=h.load()
 h.parent.session.header.cwd=h.home
 const ds=['a','b','c','d'].map(topic=>({...job(topic,'develop'),writeRoot:topic}))
 await b.route({quote:'保存',items:ds})
 assert.equal(h.calls.length,4)
 for(const c of h.calls.slice())b.observe(end(c.childId))
 const [one,two]=await b.route({quote:'保存',items:[job('shape','model'),job('light','model')]})
 assert.equal(one.state,'running')
 assert.equal(two.state,'queued')
 assert.throws(()=>b.dispatch(job('boss','router')),/invalid wish/)
 b.observe(end(h.calls[4].childId))
 assert.equal(b.rows.get(two.ticket).state,'running')
 assert.equal(h.calls.filter(c=>c.agentOptions.model==='k3.1-pro').length,0)
})
test('required background lookup shares the reader limit, wakes once and hands evidence to its owner',async t=>{
 const h=harness(t),b=h.load()
 const launch=h.api.startActivation
 h.api.startActivation=async spec=>({...await launch(spec),result:Promise.resolve({stopReason:'completed',output:[{type:'text',text:'source:1'}]})})
 for(const topic of ['a','b','c'])await b.submit(job(topic,'scout'))
 const w=await b.submit({...job('owner'),lookup:'which contract?'})
 const row=b.rows.get(w.ticket)
 assert.equal(row.research[0].state,'queued')
 assert.equal(h.calls.length,4)
 const wait=b.research(row,{question:row.lookup,wait:true})
 b.observe(end(h.calls[0].childId))
 assert.equal((await wait).text,'source:1')
 assert.equal(h.calls.length,5)
 assert.equal(h.calls[4].delivery,'caller')
})
test('new explicit verification uses Flash after an old M4 failure without resuming its child',async t=>{
 const h=harness(t),b=h.load()
 const req=job('check','verify')
 const a=await b.submit(req),row=b.rows.get(a.ticket)
 row.model.model='MiniMax-M4'
 const child=row.childId
 b.finish(row,'failed','quota')
 assert.equal((await b.submit(req)).reused,true)
 const next=await b.submit({...req,stage:'review-text'})
 assert.equal(next.ticket,a.ticket)
 assert.equal(h.calls[1].agentOptions.model,'deepseek-v4.1-flash')
 assert.notEqual(h.calls[1].childId,child)
 assert.equal(h.messages.length,0)
})
test('large read-only contexts get one closing hint per assignment, writers stay untouched',async t=>{
 const h=harness(t),b=h.load()
 await b.submit(job('facts','scout'));await b.submit(job('core'))
 const [ds,glm]=h.calls.map(c=>c.childId)
 b.observeUsage(ds,{inputTokens:12000})
 assert.deepEqual(b.takeNotes(ds),[])
 b.observeUsage(ds,{inputTokens:181000})
 assert.match(b.takeNotes(ds)[0],/BLOCKED/)
 for(const id of [ds,glm]){
  b.observeUsage(id,{inputTokens:209000})
  assert.deepEqual(b.takeNotes(id),[])
 }
})
test('exceptional roles cannot be configured as the swarm or hidden lookup',async t=>{
 const h=harness(t),b=h.load()
 b.config.models={build:{model:'k3.1-pro'},scout:{model:'MiniMax-M4'}}
 assert.throws(()=>b.dispatch(job('core')),/router/)
 const a=await b.submit(job('idea','develop'))
 await assert.rejects(b.research(b.rows.get(a.ticket),{question:'why?'}),/MiniMax/)
 assert.equal(h.calls.length,1)
})
test('a queued lookup cannot outlive its owner',async t=>{
 const h=harness(t),b=h.load()
 for(const topic of ['a','b','c'])await b.submit(job(topic,'scout'))
 const owner=await b.submit({...job('worker'),lookup:'why?'})
 const row=b.rows.get(owner.ticket)
 const wait=b.research(row,{question:'why?',wait:true})
 b.stop(row)
 b.observe(end(h.calls[1].childId))
 assert.equal((await wait).state,'cancelled')
 assert.equal(h.calls.length,4)
})

test('serial developers cannot escape the project, request escalation or manage host jobs',async t=>{
 for(const role of ['build','develop']){
  const h=harness(t),b=h.load()
  h.parent.session.header.cwd=h.home
  const {ticket}=await b.submit(job('code',role)),row=b.rows.get(ticket),id=row.childId
  assert.equal(b.permit(id,'edit',{file_path:'src/app.js'}),true)
  for(const name of ['bash','posix','pwsh','job_output','job_kill','job_list','working_directory','apply_patch','skill','subagent','wish_check','ops_execute'])
   assert.equal(b.permit(id,name,{command:'date'}),false,name)
  for(const file_path of ['/tmp/out','../x','.env.local','.git/config','.ssh/config','.dsh/auth.json']){
   for(const name of ['read','write','edit'])assert.equal(b.permit(id,name,{file_path}),false,name+file_path)
   assert.equal(b.permit(id,'ops_inspect_local_file',{path:file_path}),false)
  }
  assert.equal(b.permit(id,'ops_glob',{pattern:'../**'}),false)
  assert.equal(b.permit(id,'grep',{path:'.',pattern:'needle'}),true)
  assert.equal(b.permit(id,'read',{file_path:'src/app.js',sandbox_permissions:'require_escalated'}),false)
  const args={command:'isolated',timeoutMs:90000}
  b.tests.set('once',{childId:id,command:args.command})
  assert.equal(b.permit(id,'bash',args,'once'),true)
  for(const extra of [{command:'date'},{timeoutMs:1},{run_in_background:true},{sandbox_permissions:'require_escalated'}])
   assert.equal(b.permit(id,'bash',{...args,...extra},'once'),false)
  assert.equal(b.permit(id,'bash',args,'other'),false)
 }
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

test('real tool registration binds one launch per worker and blocks optimistic delivery on lost receipt',async t=>{
 const h=harness(t),defs=new Map(),hooks={}
 h.parent.session.header.cwd=h.home
 let guard,finish,calls=0
 const scope={agents:new Map([['parent',h.parent]]),subagents:h.api,
  tools:{guard:f=>{guard=f},register:def=>defs.set(def.name,def),
   execute:({calls:[call],agent})=>{
    calls++
    assert.equal(guard({agent,name:call.name,arguments:JSON.parse(call.arguments),callId:call.id}),undefined)
    return new Promise(resolve=>{finish=()=>resolve({results:[{result:{content:[{text:'[still running after 90000ms; moved to background job bash-123]'}]}}]})})
   }},
  systemPrompt:{context(){}},effect(){},on:(name,f)=>{hooks[name]=f}}
 installWishPTC({effect(){},inject:(_,f)=>f(scope)},{config:{},home:h.home,preset:()=> 'wish-ptc'})
 const main={agent:h.parent}
 await defs.get('wish_dispatch').execute(job('worker'),main)
 const id=h.calls[0].childId,worker={agent:{session:{id,header:{parentSession:'parent'}}}}
 const run=()=>defs.get('wish_test').execute({command:'node --test'},worker)
 const pending=run()
 assert.equal((await run()).state,'busy')
 assert.equal(calls,1)
 finish()
 assert.equal((await pending).state,'failed')
 hooks['session/event'](h.parent.session,{...end(id),seq:2})
 assert.equal((await defs.get('wish_tasks').execute({},main)).tickets[0].state,'blocked')
})

test('denied edits and shell calls cannot be reported as done without allowed alternatives',async t=>{
 for(const recover of [false,true]){
  const h=harness(t),b=h.load()
  b.config.autoRecovery=false
  const {ticket}=await b.submit(job('worker')),row=b.rows.get(ticket)
  const calls=[],session={id:row.childId,snapshotEvents:()=>calls}
  function result(name,isError,text='Error: This tool is outside the assigned worker role.'){
   const callId='tool-'+calls.length
   calls.push({type:'tool/call',data:{name,callId,arguments:'{}'}})
   b.observeWorker(session,{seq:calls.length,data:{message:{toolCallId:callId,isError,content:[{type:'text',text}]}}})
  }
  result('bash',true)
  result('write',true)
  result('read',false,'file')
  assert.deepEqual(row.denied,['test','edit'])
  if(recover){
   result('wish_test',false,'{"state":"ready"}')
   result('edit',false,'saved')
  }
  b.observe(end(row.childId))
  assert.equal(row.state,recover?'ready':'blocked')
 }
})

test('same wish: Flash polishes while GLM builds, sends evidence once and waits for neither peer nor router',async t=>{
 const h=harness(t),b=h.load()
 h.parent.session.header.cwd=h.home
 const batch={quote:'保存',items:[
  {...job('core'),writeRoot:'src/storage'},
  {...job('polish'),focus:'polish',writeRoot:'web'},
  {...job('other','develop'),quote:'修复',writeRoot:'tools'},
  {...job('join','verify'),after:['core','polish']}
 ]}
 const ids=await b.route(batch)
 const [core,polish,other]=ids.map(x=>b.rows.get(x.ticket))
 assert.equal(polish.model.model,'deepseek-v4.1-flash')
 assert.equal(h.calls.length,3)
 assert.equal(b.permit(polish.childId,'edit',{file_path:'src/storage/a.js'}),false)
 assert.equal(b.permit(polish.childId,'wish_signal'),true)
 const info={to:'polish',text:'Storage.save returns Promise<void>'}
 assert.throws(()=>b.signal(other,info),/peer/)
 assert.throws(()=>b.signal(core,{...info,to:'join'}),/peer/)
 assert.throws(()=>b.signal(core,{...info,text:'x'.repeat(501)}),/invalid/)
 assert.equal(b.signal(core,info).state,'queued')
 assert.equal(b.signal(core,info).state,'duplicate')
 const resumed=h.load()
 assert.match(resumed.takeNotes(polish.childId).join(' '),/Storage.save/)
 assert.deepEqual(resumed.takeNotes(polish.childId),[])
 assert.equal(h.messages.length,0)
 b.finish(core,'ready','API ready')
 assert.equal(h.calls.length,3)
 assert.equal(b.takeNotes(polish.childId).length,1)
 b.finish(polish,'ready','UI ready')
 assert.equal(h.calls.length,4)
 assert.ok(!b.permit(polish.childId,'wish_signal'))
})
test('peer advice cannot cross a follow-up or resuscitate a stopped task',async t=>{
 const h=harness(t),b=h.load()
 h.parent.session.header.cwd=h.home
 const ids=await b.route({quote:'保存',items:[{...job('api'),writeRoot:'api'},{...job('ui','develop'),writeRoot:'web'}]})
 const [api,ui]=ids.map(x=>b.rows.get(x.ticket))
 for(let i=0;i<3;i++)b.signal(ui,{to:'api',text:'data '+i})
 assert.throws(()=>b.signal(ui,{to:'api',text:'fourth'}),/limit/)
 h.events.push({...h.events[0],seq:7})
 await b.submit(job('api'))
 assert.deepEqual(b.takeNotes(api.childId),[])
 assert.throws(()=>b.signal(ui,{to:'api',text:'new'}),/peer/)
 b.stop(ui)
 assert.throws(()=>b.signal(ui,{to:'api',text:'late'}))
})
test('REA summary tools belong only to GLM on explicit local artifact assignments',async t=>{
 const {writeFileSync}=await import('node:fs')
 const h=harness(t),b=h.load(),path=join(h.home,'model.bin')
 h.parent.session.header.cwd=h.home
 writeFileSync(path,'fixture')
 const name='mcp__rea__inspect_model_artifact'
 const id=b.dispatch({...job('asset'),focus:'rea'}).ticket
 const worker=b.rows.get(id).childId
 assert.ok(b.permit(worker,name,{path}))
 for(const tool of ['edit','write','wish_issue','wish_research','wish_signal','bash','wish_test'])assert.equal(b.permit(worker,tool),false)
 assert.ok(!b.permit(worker,name,{path:'/etc/passwd'}))
 assert.ok(!b.permit(worker,name,{path,detail:'complete'}))
 assert.ok(!b.permit(worker,'mcp__rea__extract_artifact',{path}))
 assert.throws(()=>b.dispatch({...job('other','develop'),focus:'rea'}))
 b.finish(b.rows.get(id),'ready','done')
 const normal=b.dispatch(job('normal')).ticket
 assert.ok(!b.permit(b.rows.get(normal).childId,name,{path}))
})

test('same relative path in separate registered checkouts runs concurrently and still requires integration',async t=>{
 const {mkdirSync,writeFileSync}=await import('node:fs')
 const h=harness(t),b=h.load()
 const main=h.parent.session.header.cwd=join(h.home,'repo')
 const other=join(h.home,'other'),admin=join(main,'.git/worktrees/other')
 mkdirSync(admin,{recursive:true});mkdirSync(other)
 writeFileSync(join(other,'.git'),'gitdir: '+admin+'\n')
 writeFileSync(join(admin,'commondir'),'../..\n')
 writeFileSync(join(admin,'gitdir'),join(other,'.git')+'\n')
 const wave=await b.route({quote:'保存',items:[
  {...job('base'),writeRoot:'src'},
  {...job('polish','develop'),focus:'polish',workspace:other,writeRoot:'src'},
  {...job('integrate'),after:['base','polish']}
 ]})
 assert.deepEqual(wave.map(r=>r.state),['running','running','queued'])
 const [base,polish]=wave.map(r=>b.rows.get(r.ticket))
 assert.ok(!b.permit(polish.childId,'write',{file_path:join(main,'src/file')}))
 assert.ok(b.permit(polish.childId,'write',{file_path:join(other,'src/file')}))
 b.signal(base,{to:'polish',text:'Use schema 2'})
 assert.match(b.takeNotes(polish.childId)[0],/schema 2/)
 b.finish(base,'ready','main ready')
 b.finish(polish,'blocked','cannot write')
 assert.equal(b.rows.get(wave[2].ticket).state,'blocked')
})
