import { test } from 'node:test'
import assert from 'node:assert/strict'
import { directRoute, orderedStream } from './direct-keys.mjs'

const pool = () => ['first','second','third'].map(ref => ({ref, until:0, starts:[]}))
const usage = {type:'usage', usage:{inputTokens:1}}
const text = {type:'text-delta', text:'ok'}
const fail = code => ({type:'finish',reason:{kind:'error',failure:{code}}})
const run = (slots, send, t=0) => Array.fromAsync(orderedStream(slots,undefined,send,()=>t))

test('additional keys require the exact endpoint, model and primary reference', () => {
  const model = {id:'glm-5.4',baseUrl:'https://open.bigmodel.cn/api/anthropic'}
  const route = (m=model,ref='TEAM_GLM_API_KEY') => directRoute('team-glm',m,ref)
  assert.equal(route().length,3)
  assert.equal(route({...model,baseUrl:'https://example.org'}),undefined)
  assert.equal(route({...model,id:'other'}),undefined)
  assert.equal(route(model,'OTHER_KEY'),undefined)
})

test('in-order failover hides failed usage, then retries primary after cooldown', async () => {
  const slots=pool(), calls=[]
  async function* send(ref) {
    calls.push(ref)
    if (ref==='first') { yield usage; yield fail('RATE_LIMIT') }
    else if (ref==='second') { yield fail('QUOTA') }
    else yield text
  }
  assert.deepEqual(await run(slots,send),[text])
  assert.deepEqual(await run(slots,send,5000),[text])
  await run(slots,send,60001)
  assert.deepEqual(calls,['first','second','third','third','first','second','third'])
})

test('never replay tool calls, partial replies, invalid requests, overflow or cancellation',async()=>{
  for(const out of [[{type:'block-start',blockType:'tool-call'},fail('RATE_LIMIT')],[text,fail('AUTH')],[fail('INVALID_REQUEST')],[fail('CONTEXT_WINDOW_EXCEEDED')],[fail('SERVER')]]) {
    let n=0
    const chunks=await run(pool(), async function*(){ n++;yield* out })
    assert.equal(n,1)
    assert.deepEqual(chunks,out)
  }
  await assert.rejects(Array.fromAsync(orderedStream(pool(),AbortSignal.abort(),async function*(){assert.fail()})),{name:'AbortError'})
})

test('all keys exhausted emit one error and refuse new work during cooldown',async()=>{
  const slots=pool()
  assert.deepEqual(await run(slots,async function*(){yield usage;yield fail('AUTH')}),[usage,fail('AUTH')])
  const result=await run(slots,async function*(){assert.fail()},100)
  assert.equal(result[0].reason.failure.code,'RATE_LIMIT')
})

test('rate budget is per key, missing credentials advance but transport errors do not',async()=>{
  const slots=pool(), calls=[]
  slots[0].rpm=1
  async function* send(ref) {
    calls.push(ref)
    if(ref==='second') throw Object.assign(new Error('missing'),{code:'MISSING_CREDENTIAL'})
    yield text
  }
  await Promise.all([run(slots,send),run(slots,send)])
  await run(slots,send,60001)
  assert.deepEqual(calls,['first','second','third','first'])
  await assert.rejects(run(slots,async function*(){throw new Error('transport')}), /transport/)
})
