import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {chmodSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {matchingProject,streamCodexReview} from '../lib/codex-review.js'

test('local Desktop grouping selects the closest actual ancestor, never a sibling',()=>{
 const root=mkdtempSync(join(tmpdir(),'projects-'))
 try{
  const sub=join(root,'a')
  mkdirSync(sub)
  const projects=[root,sub].map(path=>({projectId:path,projectKind:'local',hostId:'local',rootPaths:[path]}))
  assert.equal(matchingProject(projects,join(sub,'lib')),sub)
  assert.equal(matchingProject(projects,sub+'bc'),root)
  assert.equal(matchingProject(projects,root+'-other'),null)
  assert.equal(matchingProject([{...projects[0],hostId:'remote'}],sub),null)
 }finally{rmSync(root,{recursive:true,force:true})}
})

test('Desktop uses one real project thread for request and receipt, rejects mismatched model',async()=>{
 const root=mkdtempSync(join(tmpdir(),'desktop-'))
 const socket=createServer(),address=join(root,'desktop.sock')
 try{
  await new Promise(resolve=>socket.listen(address,resolve))
  chmodSync(address,0o600)
  writeFileSync(join(root,'main.js'),'let count = 1')
  const binary=join(root,'fixture.cjs')
  writeFileSync(binary,`#!/usr/bin/env node
const assert=require('node:assert/strict')
let round=0,model,turns=[]
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const {id,method,params:p}=JSON.parse(line)
 if(!id)return
 let result={}
 if(method==='thread/start'){
  model=p.model
  if(p.permissions){
   assert.equal(p.permissions,':workspace');assert.equal(p.approvalPolicy,'on-request')
   assert.equal(p.approvalsReviewer,'auto_review');assert.equal(p.cwd,__dirname)
   result={thread:{id:'visible'},approvalPolicy:p.approvalPolicy,approvalsReviewer:model==='blocked'?'user':p.approvalsReviewer,activePermissionProfile:{id:p.permissions}}
  }else{
   assert.equal(p.sandbox,'read-only');assert.equal(p.approvalPolicy,'never')
   result={thread:{id:'launcher'}}
  }
 }
 if(method==='thread/settings/update'){
  assert.equal(p.threadId,'visible');assert.equal(p.approvalsReviewer,'auto_review')
  assert.equal(p.effort,'medium');assert.equal(p.permissions,':workspace')
 }
 if(method==='mcpServer/tool/call'){
  const args=p.arguments
  let value
  if(p.tool==='list_projects')value={projects:[{projectKind:'local',projectId:'A',hostId:'local',rootPaths:[__dirname]}]}
  if(p.tool==='create_thread'){
   assert.equal(args.target.projectId,'A');assert.equal(args.thinking,'medium');assert.match(args.prompt,/test goal/)
   value={threadId:'visible',hostId:'local'}
  }
  if(p.tool==='wait_threads')value={wake:{reason:'turnCompleted',turnId:String(round)}}
  if(p.tool==='move_thread_to_project'){
   assert.equal(turns.length,1);assert.equal(args.projectId,'A');assert.equal(args.threadId,'visible')
   value={threadId:'visible'}
  }
  if(p.tool==='send_message_to_thread'&&args.prompt.includes('test goal')){
    assert.equal(args.threadId,'visible');assert.equal(args.thinking,'medium')
    value={threadId:'visible'}
  }else if(p.tool==='send_message_to_thread'){
   assert.equal(args.threadId,'visible');assert.match(args.prompt,/read:main.js/);assert.match(args.prompt,/let count/)
   round++;value={}
  }
  result={content:[{text:JSON.stringify(value)}]}
 }
 if(method==='thread/read'){
  assert.equal(p.threadId,'visible')
  turns.push({id:String(round),status:'completed',items:[{type:'agentMessage',text:round?'done':JSON.stringify({requests:[{tool:'review_inspect',operation:'read',path:'main.js'}]})}]})
  result={thread:{cwd:__dirname,model:'gpt-6.3-astra',reasoningEffort:'medium',turns}}
 }
 console.log(JSON.stringify({id,result}))
})`,{mode:0o700})
  const run={root,enabled:true,depth:'lite',title:'sample',cfg:{binary,pipeDirectory:root,model:'gpt-6.3-astra',reasoningEffort:'medium'},trace:[]}
  const review=()=>Array.fromAsync(streamCodexReview({system:'test goal',messages:[],signal:AbortSignal.timeout(8000)},run))
  assert.deepEqual(await review(),[{type:'text-delta',text:'done'}])
  assert.equal(run.codexThreadId,'visible')
  assert.equal(run.trace[0].evidence.path,'main.js')
  run.current=()=>false
  await assert.rejects(review(),/codex-review-goal-changed/)
  run.current=()=>true
  run.attemptPath=join(root,'goal.attempt')
  await review()
  await assert.rejects(review(),/codex-review-already-dispatched/)
  delete run.attemptPath
  run.cfg.approvalMode='unknown'
  await assert.rejects(review(),/unsupported-approval-mode/)
  run.cfg.approvalMode='approve-for-me'
  assert.deepEqual(await review(),[{type:'text-delta',text:'done'}])
  assert.equal(run.approvalsReviewer,'auto_review')
  run.cfg.model='blocked'
  await assert.rejects(review(),/approval-settings-mismatch/)
  run.cfg.model='other'
  await assert.rejects(review(),/settings-mismatch/)
  chmodSync(root,0o755)
  await assert.rejects(review(),/unsafe-runtime-directory/)
 }finally{socket.close();rmSync(root,{recursive:true,force:true})}
})

test('only the current hash-addressed attachment can supply a screenshot path',async()=>{
 const {localEvidencePath}=await import('../lib/advisor-subjects.js')
 const {createHash}=await import('node:crypto')
 const home=mkdtempSync(join(tmpdir(),'receipt-'))
 try{
  const hash=createHash('sha256').update('actual').digest('hex')
  const folder=join(home,'attachments/v1/objects',hash.slice(0,2))
  mkdirSync(folder,{recursive:true})
  const attachment={attachmentId:'sha256:'+hash,name:'acceptance.png'}
  const path=join(folder,hash)
  assert.equal(localEvidencePath(home,attachment),null)
  writeFileSync(path,'actual')
  assert.equal(localEvidencePath(home,attachment),path)
  writeFileSync(path,'different')
  assert.equal(localEvidencePath(home,attachment),null)
  assert.equal(localEvidencePath(home,{attachmentId:'sha256:../../private'}),null)
 }finally{rmSync(home,{recursive:true,force:true})}
})
