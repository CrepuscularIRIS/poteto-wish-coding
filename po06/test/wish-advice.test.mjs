import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,symlinkSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Research} from '../lib/wish-advice.js'
import {saveAsset} from '../lib/wish-ptc.js'

const tick=()=>new Promise(resolve=>setImmediate(resolve))
function harness(){
 const calls=[],events=[]
 const row={id:'a',role:'build',request:'LOCAL REQUEST',assignment:'one',state:'running',requestSeq:1,childId:'worker-a'}
 const board={parent:{id:'router'},rows:new Map([[row.id,row]]),allowed:()=>true,
  api:{async startActivation(spec){
   const call={spec}
   calls.push(call)
   return {result:new Promise(resolve=>{call.resolve=(text,stopReason='completed')=>resolve({output:[{text,type:'text'}],stopReason})})}
  }},save(){},log:e=>events.push(e),cards:()=>['private card']}
 const ds=new Research(board)
 const ask=(question,opts={})=>ds.start(row,{question,...opts},{model:'test-flash'},'scout')
 return {ds,row,calls,board,ask,events}
}
test('a missing fact starts one investigation; no timer, rephrased whitespace or duplicate wait starts a second',async()=>{
 const {ds,calls,ask}=harness()
 const a=await ask('where is it?')
 assert.equal((await ask('where  is it?')).id,a.id)
 assert.equal((await ask('something else')).state,'busy')
 const wait=ask('where is it?',{wait:true})
 calls[0].resolve('source.ts:5')
 assert.equal((await wait).text,'source.ts:5')
 assert.equal(calls.length,1)
 assert.deepEqual(ds.take('worker-a'),[])
})
test('read policy off means no lookup, no pending delivery after revocation',async()=>{
 const {board,ds,ask,calls}=harness()
 board.allowed=()=>false
 await assert.rejects(ask('x'),/unavailable/)
 assert.equal(calls.length,0)
 board.allowed=()=>true;await ask('x');board.allowed=()=>false
 calls[0].resolve('ignored');await tick();board.allowed=()=>true
 assert.deepEqual(ds.take('worker-a'),[])
})
test('public GitHub question does not forward user text or domain cards',async()=>{
 const {ask,calls,ds}=harness()
 await ask('vite plugin API',{focus:'github'})
 assert.doesNotMatch(JSON.stringify(calls[0].spec.prompt),/LOCAL REQUEST|private card/)
 calls[0].resolve('github.com/example');await tick()
 assert.deepEqual(ds.take('worker-b'),[])
 assert.deepEqual(ds.take('worker-a'),['github.com/example'])
})
test('worker failure is surfaced without replay; different investigation still works',async()=>{
 const {ask,calls,events}=harness()
 await ask('broken')
 calls[0].resolve('', 'failed');await tick()
 assert.equal((await ask('broken')).state,'failed')
 assert.equal(events.at(-1).status,'failed')
 assert.equal(calls.length,1)
 await ask('fresh');calls[1].resolve('ok')
})
test('stop or supersede cancels the pending child and invalidates late evidence',async()=>{
 const {ask,ds,calls,row}=harness()
 await ask('q')
 ds.cancel(row)
 assert.equal(calls[0].spec.signal.aborted,true)
 calls[0].resolve('stale');await tick()
 assert.deepEqual(ds.take('worker-a'),[])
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
