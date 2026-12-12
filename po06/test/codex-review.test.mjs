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
 if(method==='thread/start'){model=p.model;result={thread:{id:'launcher'}}}
 if(method==='mcpServer/tool/call'){
  const args=p.arguments
  let value
  if(p.tool==='list_projects')value={projects:[{projectKind:'local',projectId:'A',hostId:'local',rootPaths:[__dirname]}]}
  if(p.tool==='create_thread'){
   assert.equal(args.target.projectId,'A');assert.equal(args.thinking,'high');assert.match(args.prompt,/test goal/)
   value={threadId:'visible',hostId:'local'}
  }
  if(p.tool==='wait_threads')value={wake:{reason:'turnCompleted',turnId:String(round)}}
  if(p.tool==='send_message_to_thread'){
   assert.equal(args.threadId,'visible');assert.match(args.prompt,/read:main.js/);assert.match(args.prompt,/let count/)
   round++;value={}
  }
  result={content:[{text:JSON.stringify(value)}]}
 }
 if(method==='thread/read'){
  assert.equal(p.threadId,'visible')
  turns.push({id:String(round),status:'completed',items:[{type:'agentMessage',text:round?'done':JSON.stringify({requests:[{tool:'review_inspect',operation:'read',path:'main.js'}]})}]})
  result={thread:{cwd:__dirname,model:'gpt-6.2-sol',reasoningEffort:'high',turns}}
 }
 console.log(JSON.stringify({id,result}))
})`,{mode:0o700})
  const run={root,enabled:true,depth:'lite',title:'sample',cfg:{binary,pipeDirectory:root,model:'gpt-6.2-sol',reasoningEffort:'high'},trace:[]}
  const review=()=>Array.fromAsync(streamCodexReview({system:'test goal',messages:[],signal:AbortSignal.timeout(8000)},run))
  assert.deepEqual(await review(),[{type:'text-delta',text:'done'}])
  assert.equal(run.codexThreadId,'visible')
  assert.equal(run.trace[0].evidence.path,'main.js')
  run.cfg.model='other'
  await assert.rejects(review(),/settings-mismatch/)
  chmodSync(root,0o755)
  await assert.rejects(review(),/unsafe-runtime-directory/)
 }finally{socket.close();rmSync(root,{recursive:true,force:true})}
})
