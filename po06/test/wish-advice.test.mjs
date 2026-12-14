import test from 'node:test'
import assert from 'node:assert/strict'
import {createWishAdvice} from '../lib/wish-advice.js'

const tick=()=>new Promise(resolve=>setImmediate(resolve))
function lab(){
 const calls=[],logs=[],events=[]
 const session={id:'p',header:{agentPreset:'wish-ptc'},snapshotEvents:()=>events}
 const child={id:'session-wptc-build-test',header:{parentSession:'p',origin:'subagent'}}
 let seq=0,enabled=true
 const row={role:'build',state:'running',task:'核实保存逻辑',requestSeq:1}
 const wish={enabled:s=>s===session&&session.header.agentPreset==='wish-ptc',busy:()=>row.state==='running',
  worker:s=>s===child&&row.state==='running'?{session,row}:null,flash:{provider:'local',model:'test-flash'}}
 const advice=createWishAdvice({wish,allowed:()=>enabled,ready:async()=>true,log:x=>logs.push(x),
  infer:args=>new Promise(resolve=>calls.push({...args,resolve}))})
 function emit(type,data,target=session){
  const e={type,seq:++seq,data}
  if(target===session)events.push(e)
  advice.observe(target,e)
 }
 function user(content='开发一个带自动保存和导出功能的离线编辑器'){emit('user/message',{source:{kind:'user'},content})}
 function run(command,error=true,target=child){
  const callId='c'+seq
  emit('tool/call',{callId,name:'bash',arguments:JSON.stringify({command,description:'test recovery'})},target)
  emit('tool/result',{message:{toolCallId:callId,isError:error,content:[{type:'text',text:error?'FAILED SECRET_RAW_OUTPUT':'ok'}]}},target)
 }
 const stage=(name,target)=>emit('todo/write',{todos:[{content:name,status:'in_progress'}]},target)
 const take=messages=>advice.take(session,messages)
 return {calls,logs,session,child,row,emit,user,run,stage,take,disable:()=>{enabled=false},dispose:advice.dispose}
}
test('start in background, give Kimi one actionable suggestion, ignore trivial, off and normal PTC',async()=>{
 const h=lab()
 for(const text of ['你好','继续','改个错别字','解释一下这是什么意思？'])h.user(text)
 await tick();assert.equal(h.calls.length,0)
 h.user();await tick()
 assert.equal(h.calls.length,1)
 assert.equal(h.calls[0].reason,'wish-intent')
 assert.equal(h.calls[0].model,'test-flash')
 assert.match(h.calls[0].system,/top professional/)
 assert.deepEqual(h.take(),[])
 h.calls[0].resolve('[do] (恢复) 先确认崩溃后的草稿是否仍在。')
 await tick();assert.match(h.take()[0].text,/草稿/);assert.deepEqual(h.take(),[])
 h.stage('检查');await tick();h.calls[1].resolve('on_track');await tick()
 assert.deepEqual(h.take(),[])
 h.disable();h.user();await tick();assert.equal(h.calls.length,2)
 const other=lab();other.session.header.agentPreset='ptc';other.user();await tick();assert.equal(other.calls.length,0)
})
test('coalesce TODO changes, prioritise a repeated child failure and drop resolved checks',async()=>{
 const h=lab();h.user();await tick()
 h.stage('保存');h.stage('保存');h.stage('导出',h.child)
 h.run('pytest -k private_flag');h.run('pytest -k private_flag')
 await tick();assert.equal(h.calls.length,1)
 h.calls[0].resolve('on_track');await tick()
 assert.equal(h.calls[1].reason,'repeat-check')
 assert.doesNotMatch(JSON.stringify(h.calls[1].payload),/private_flag|SECRET_RAW_OUTPUT/)
 h.run('pytest -k private_flag',false)
 h.calls[1].resolve('[do] (stale) retry');await tick()
 assert.deepEqual(h.take(),[])
 assert.equal(h.calls[2].reason,'milestone')
 h.calls[2].resolve('[do] (export) 保存前测试空文档');await tick()
 assert.equal(h.take().length,1)
 h.stage('导出',h.child);await tick();assert.equal(h.calls.length,3)
})
test('only the first successful preview triggers, new input or Goal invalidates old results',async()=>{
 const h=lab();h.user('继续')
 const render=(name,isError)=>h.emit('tool/ptc-dispatch',{name:'write',arguments:{file_path:name},isError})
 render('config.json',false);render('index.html',true);await tick();assert.equal(h.calls.length,0)
 render('index.html',false);render('second.html',false);await tick()
 assert.equal(h.calls[0].reason,'first-artifact')
 h.user();await tick();assert.ok(h.calls[0].signal.aborted)
 h.calls[0].resolve('[do] (late) old');await tick();assert.deepEqual(h.take(),[])
 h.emit('goal/change',{goal:{id:'g',revision:1,phase:'active',objective:'离线编辑器'}})
 h.emit('goal/change',{goal:{id:'g',revision:2,phase:'paused'}})
 for(const call of h.calls)call.resolve('[do] (old) stale')
 await tick();assert.deepEqual(h.take(),[])
 h.dispose()
})
test('worker selection cannot reset the parent. Native non-zero exit markers count without isError',async()=>{
 const h=lab()
 h.user();await tick()
 h.emit('agent-preset/selected',{agentPreset:'standard'},h.child)
 h.emit('turn/end',{reason:{kind:'completed'}},h.child)
 assert.equal(h.calls[0].signal.aborted,false)
 for(const callId of ['c1','c2']){
  h.emit('tool/call',{name:'bash',callId,arguments:'{"command":"exit 7"}'},h.child)
  h.emit('tool/result',{message:{toolCallId:callId,isError:false,content:[{type:'text',text:'(no output)\n[exit code: 7]'}]}},h.child)
 }
 h.calls[0].resolve('[do] (intent) goal');await tick()
 assert.equal(h.calls[1].reason,'repeat-check')
 assert.equal(h.calls[1].payload.observation,'exit 7')
 h.calls[1].resolve('[do] (test) check');await tick()
 assert.deepEqual(h.take().map(x=>x.topic),['test','intent'])
 assert.deepEqual(h.take(),[])
})
test('one opening per wish across Goal creation, and no leakage into a claimed human turn',async()=>{
 const h=lab()
 h.user()
 h.emit('goal/change',{goal:{id:'g',phase:'active',revision:1,objective:'离线编辑器'}})
 await tick()
 h.calls[0].resolve('[do] (cache) old');await tick()
 assert.equal(h.calls.length,1)
 assert.deepEqual(h.take([{source:{kind:'user'}}]),[])
 assert.deepEqual(h.take(),[])
})
test('discard late stage and worker results, never repeat a failed request on the clock',async()=>{
 const h=lab()
 h.user('继续')
 h.stage('整理')
 await tick()
 h.stage('交付')
 h.calls[0].resolve('[do] (old) stale');await tick()
 assert.deepEqual(h.take(),[])
 h.calls[1].resolve('bad envelope');await tick()
 assert.equal(h.logs.at(-1).status,'invalid-output')
 for(let i=0;i<50;i++)h.emit('step/end',{step:i})
 h.user('继续')
 h.stage('old worker',h.child)
 h.run('old');h.run('old');await tick()
 assert.equal(h.calls.length,2)
})
