import test from 'node:test'
import assert from 'node:assert/strict'
import {createCollaborationLedger,mergeCollaborationRuns,attachProposalDelivery} from '../lib/meta-supervisor.js'
test('history groups actual calls, preserves details and distinguishes unknown old results',()=>{
 const l=createCollaborationLedger({now:()=>500000})
 const base={sessionId:'s',trigger:'meta-supervisor',role:'kimi',model:'k3.1-pro',time:1}
 l.ingest({...base,status:'start',runId:'a'})
 l.ingest({...base,status:'complete',runId:'a',ms:900,outcome:'no-new-proposals',items:[]})
 l.ingest({...base,status:'start',time:2})
 l.ingest({...base,sessionId:'other',status:'start',runId:'b'})
 l.ingest({sessionId:'s',trigger:'intercept-start',runId:'w',at:new Date(3).toISOString()})
 l.ingest({sessionId:'s',trigger:'intercept',runId:'w',ok:true,ms:25,model:'deepseek-v4.1-flash',toolCalls:2,interpretHead:'draft'})
 l.ingest({sessionId:'s',trigger:'intercept-result',runId:'w',ok:true,ms:30,summary:'actual packet'})
 const rows=l.list('s')
 assert.equal(rows.length,3)
 assert.equal(rows[0].summary,'actual packet')
 assert.equal(rows[0].tools,2)
 assert.equal(rows[1].status,'unknown')
 assert.equal(rows[1].ms,null)
 assert.equal(rows[2].outcome,'no-new-proposals')
 assert.equal(l.list('other').length,1)
})

test('historical final review has one row when matching persisted detailed result',()=>{
 const old={id:'old',legacy:true,kind:'review',model:'litellm/gpt-6.2-sol',status:'complete',startedAt:1000,ms:10000}
 const result={id:'run',kind:'review',model:old.model,status:'complete',startedAt:1070,ms:9930,summary:'finding'}
 const rows=mergeCollaborationRuns([old],[result])
 assert.equal(rows.length,1)
 assert.equal(rows[0].id,'run')
 assert.equal(rows[0].summary,'finding')
 assert.equal(mergeCollaborationRuns([{...old,startedAt:1}],[{...result,startedAt:4000}]).length,2)
})


test('actual supervisor start preserves turn and step for inline view',()=>{
 const l=createCollaborationLedger({now:()=>1000});l.ingest({sessionId:'s',trigger:'meta-supervisor',role:'flash',runId:'r',status:'start',time:100,turn:5,step:12,question:{todos:['work']}});l.ingest({sessionId:'s',trigger:'meta-supervisor',role:'flash',runId:'r',status:'complete',ms:200});const [row]=l.list('s');assert.equal(row.turn,5);assert.equal(row.step,12);assert.deepEqual(row.question,{todos:['work']})
})

test('attach delivery receipts only by actual proposal IDs, unmatched status stays unknown',()=>{
 const result=attachProposalDelivery([{id:'run',items:[{id:'a',text:'advice'},{id:'b',text:'historical'}]}],[{id:'a',status:'sent-to-worker',updatedAt:123}]);assert.equal(result[0].items[0].deliveryStatus,'sent-to-worker');assert.equal(result[0].items[0].deliveryAt,123);assert.equal(result[0].items[1].deliveryStatus,undefined)
})

test('PTC lookup and polish use their own native root and the polish reply is distinct from its question',async()=>{
 const {advisorStepAnchors}=await import('../lib/meta-supervisor.js')
 const {createAdvisorProgress}=await import('../lib/advisor-progress.js')
 const events=[{type:'tool/call',data:{turn:3,step:4,callId:'root'}},{type:'tool/ptc-dispatch-start',data:{subCallId:'nested',rootCallId:'root'}}]
 assert.deepEqual(advisorStepAnchors(events).get('nested'),{turn:3,step:4,anchorCallId:'root'})
 assert.equal(advisorStepAnchors(events).has('unrelated'),false)
 const ledger=createCollaborationLedger(),progress=createAdvisorProgress()
 ledger.ingest({sessionId:'s',runId:'ds',callId:'nested',role:'flash',trigger:'meta-supervisor',status:'start'})
 assert.equal(ledger.list('s')[0].callId,'nested')
 const runId=progress.start({sessionId:'s',callId:'nested',advisorRoute:'polish',question:'Which light?'})
 assert.equal(progress.list('s')[0].summary,'')
 progress.finish(runId,{ok:true,report:{summary:'Done',contribution:'Lower the rim light.'}})
 ledger.ingest({sessionId:'s',runId,trigger:'advisor',advisorRoute:'polish',ok:true})
 const row=mergeCollaborationRuns(ledger.list('s'),progress.list('s')).find(r=>r.id===runId)
 assert.equal(row.kind,'polish');assert.equal(row.questionText,'Which light?');assert.equal(row.summary,'Lower the rim light.')
})
