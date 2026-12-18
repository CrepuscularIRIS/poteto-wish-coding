import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {chmodSync,readFileSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {desktopPipe,matchingProject,desktopAcceptance,desktopVerdict} from '../lib/codex-review.js'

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

test('one Desktop handoff uses plain language, no follow-ups and checks project, model and approval',async()=>{
 const root=mkdtempSync(join(tmpdir(),'desktop-'))
 const socket=createServer(),address=join(root,'desktop.sock')
 try{
  await new Promise(resolve=>socket.listen(address,resolve))
  chmodSync(address,0o600)
  writeFileSync(join(root,'main.js'),'let count = 1')
  const binary=join(root,'fixture.cjs')
  writeFileSync(binary,`#!/usr/bin/env node
const assert=require('node:assert/strict')
let sends=0,model,turns=[],target
const variation=()=>require('node:fs').existsSync(__dirname+'/variation')?require('node:fs').readFileSync(__dirname+'/variation','utf8'):''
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
  if(p.tool==='read_thread'){
   value={thread:{id:'existing',hostId:'local',status:{type:variation()==='busy'?'active':'idle'},title:'DSH 验收 · prior',cwd:__dirname,model,reasoningEffort:'medium'}}
  }
  if(['create_thread','send_message_to_thread'].includes(p.tool)){
   target=args.threadId||'visible'
   assert.equal(++sends,1)
   require('node:fs').appendFileSync(__dirname+'/dispatches','1')
   if(model==='ambiguous')return console.log(JSON.stringify({id,result:{isError:true}}))
   assert.equal(args.thinking,'medium');assert.match(args.prompt,/test goal/)
   assert.match(args.prompt,/main.js/);assert.match(args.prompt,/玩家/);assert.match(args.prompt,/^Review our process against my original goal,/);assert.ok(args.prompt.length<550)
   assert.doesNotMatch(args.prompt,/review_probe|review_inspect|requests|JSON|should not leak|sha256/i)
   if(p.tool==='create_thread')assert.equal(args.target.projectId,'A')
   else if(target==='existing')assert.match(args.prompt,/新工单/)
   else assert.equal(args.threadId,'visible')
   value={threadId:target,hostId:'local'}
  }
  if(p.tool==='wait_threads'){
   if(!sends)value={polls:[{cursor:'before',thread:{id:'existing',status:{type:'idle'}},latestTurn:{id:variation()==='user'?'other':'previous',status:'completed'}}]}
   else if(target==='existing'){
    assert.equal(args.targets[0].afterCursor,'before')
    value={wake:{reason:'turnCompleted',turnId:variation()==='stale'?'previous':'current'}}
   }else value={wake:{reason:'turnCompleted',turnId:'one'}}
  }
  if(p.tool==='move_thread_to_project'){
   if(model==='sidebar-failure')return console.log(JSON.stringify({id,result:{isError:true}}))
   assert.equal(turns.length,1);assert.equal(args.projectId,'A');assert.equal(args.threadId,'visible')
   value={threadId:'visible'}
  }
  result={content:[{text:JSON.stringify(value)}]}
 }
 if(method==='thread/turns/list'){
  assert.equal(p.limit,1);assert.equal(p.itemsView,'full');assert.equal(p.threadId,'existing')
  result={data:[{id:'current',status:'completed',items:[
   {type:'functionCallOutput',namespace:'codex_app',name:'send_message_to_thread',output:'<source_thread_id>'+(variation()==='foreign'?'someone':'launcher')+'</source_thread_id>'},
   {type:'agentMessage',text:'需修复：new result'}]}]}
 }
 if(method==='thread/read'&&p.threadId==='existing'){
  assert.equal(p.includeTurns,false)
  result={thread:{cwd:__dirname,model,reasoningEffort:'medium',turns:[]}}
 }else if(method==='thread/read'){
  assert.equal(p.threadId,'visible')
  turns.push({id:'one',status:'completed',items:[
    {id:'cmd',type:'commandExecution',status:'completed',exitCode:0,command:'node main.js',aggregatedOutput:'ok'},
    {type:'agentMessage',text:model==='old'?'{"requests":[]}':'通过：从用户入口运行，实际结果与目标一致。'}]})
  result={thread:{cwd:__dirname,model:['old','sidebar-failure'].includes(model)?model:'gpt-6.3-astra',reasoningEffort:'medium',turns}}
 }
 console.log(JSON.stringify({id,result}))
})`,{mode:0o700})
  const run={root,title:'test goal',surface:'code',cfg:{binary,pipeDirectory:root,model:'gpt-6.3-astra',reasoningEffort:'medium'}}
  const review=()=>desktopAcceptance(run,{subjects:[{path:'main.js',sha256:'should not leak'}],signal:AbortSignal.timeout(8000)})
  assert.equal((await review()).reviewStatus,'no-findings')
  assert.equal(run.codexThreadId,'visible')
  run.cfg.model='old'
  assert.equal((await review()).reviewStatus,'incomplete')
  run.cfg.model='gpt-6.3-astra'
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
  assert.equal((await review()).reviewStatus,'no-findings')
  assert.equal(run.approvalsReviewer,'auto_review')
  const count=()=>readFileSync(join(root,'dispatches'),'utf8').length
  const before=count()
  run.attemptPath=join(root,'concurrent.attempt')
  const results=await Promise.allSettled(['rev1','rev2'].map(key=>desktopAcceptance({...run,key},{
    subjects:[{path:'main.js'}],signal:AbortSignal.timeout(8000)})))
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  assert.match(results.find(r=>r.status==='rejected').reason.message,/codex-review-in-progress/)
  assert.equal(count(),before+1)
  run.attemptPath=join(root,'failed.attempt')
  run.cfg.model='ambiguous'
  await assert.rejects(review(),/codex-desktop send_message_to_thread/)
  run.cfg.model='gpt-6.3-astra'
  await assert.rejects(review(),/already-dispatched/)
  assert.equal(count(),before+2)
  delete run.attemptPath
  run.cfg.model='sidebar-failure'
  const events=[];run.onEvent=e=>events.push(e)
  assert.equal((await review()).reviewStatus,'no-findings')
  assert.equal(events.at(-1).ok,false)
  run.cfg.model='blocked'
  await assert.rejects(review(),/approval-settings-mismatch/)
  run.cfg.model='other'
  await assert.rejects(review(),/settings-mismatch/)
  run.cfg.model='gpt-6.3-astra'
  writeFileSync(join(root,'a'.repeat(32)+'.json'),JSON.stringify({codexProjectId:'A',codexThreadId:'existing',nativeTurnId:'previous',
    approvalsReviewer:'auto_review',model:run.cfg.model,effort:'medium'}))
  for(const v of ['current','stale','foreign','user','busy']){
   writeFileSync(join(root,'variation'),v)
   run.attemptPath=join(root,v+'.attempt')
   const prior=count()
   if(v==='stale'||v==='foreign')await assert.rejects(review(),new RegExp(v+'-turn'))
   else{
    const result=await review()
    assert.equal(run.codexThreadId,v==='current'?'existing':'visible')
    assert.equal(result.reviewStatus,v==='current'?'findings':'no-findings')
    if(v==='current')assert.equal(result.independentInspection.turnId,'current')
   }
   await assert.rejects(review(),/already-dispatched/)
   assert.equal(count(),prior+1)
  }
  delete run.attemptPath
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

test('native UI acceptance binds different observed frames around a real successful action on the requested surface',()=>{
 const shot=(id,code,data)=>({id,type:'mcpToolCall',server:'cua_repl',tool:'js',status:'completed',arguments:{code},result:{content:data?[{type:'text',text:JSON.stringify({content:[{type:'image',data}]})}]:[]}})
 const before=shot('1','await tab.getScreenshot()','YmVmb3Jl')
 const click=shot('2','await tab.playwright.getByRole("button").click()')
 const after=shot('3','await tab.getScreenshot()','YWZ0ZXI=')
 const browser=shot('0','let tab = await cua.createBrowserTab("iab",url,{visible:true})')
 const check=(items,surface='browser',text='通过：点击开始后进入第一关。')=>desktopVerdict({items,id:'t'},surface,text)
 for(const items of [[browser,before,after],[browser,before,click,before],[browser,click,before,after],
    [browser,before,{...click,status:'failed'},after],[browser,before,{...click,result:{content:[{type:'text',text:'Error: click failed'}]}},after],
    [{type:'commandExecution',exitCode:0,status:'completed'}],[browser,before,shot('9','await tab.getAXState()'),after]]){
   assert.equal(check(items).reviewStatus,'incomplete')
 }
 const flow=[browser,before,click,after]
 assert.equal(check(flow,'desktop').reviewStatus,'incomplete')
 assert.equal(check(flow).reviewStatus,'no-findings')
 assert.equal(check(flow).uiEvidence[0].action,'2')
 const truncated=(frame,ch)=>({...frame,result:{content:[{type:'text',text:'{"content":[{"type":"image","data":"'+ch.repeat(33000)+'…123456 chars truncated…preview"}'}]}})
 assert.equal(check([browser,truncated(before,'a'),click,truncated(after,'b')]).reviewStatus,'no-findings')
 assert.equal(check([browser,truncated(before,'a'),click,truncated(after,'a')]).reviewStatus,'incomplete')
 assert.equal(check(flow,'browser','需修复：点击后没有进度').reviewStatus,'findings')
 assert.equal(check(flow,'browser','没有正式结论').reviewStatus,'incomplete')
 assert.equal(check(flow,'browser','未验证：工具不可用').reviewStatus,'incomplete')
 assert.equal(check([],'code').reviewStatus,'incomplete')
})

test('Desktop accepts one live socket among stale entries without guessing between running apps',{skip:process.platform!=='linux'},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'desktop-pipe-'))
 const stale=join(dir,'abandoned.sock'),one=join(dir,'one.sock'),two=join(dir,'two.sock')
 const first=createServer(),second=createServer()
 const listen=async(server,path)=>{
  await new Promise((resolve,reject)=>server.once('error',reject).listen(path,resolve))
  chmodSync(path,0o600)
 }
 try{
  // A closed AF_UNIX listener leaves a stale path on abrupt exit. Rename a
  // live socket before closing so Node cannot unlink the renamed file.
  await listen(first,join(dir,'old.sock'))
  const {renameSync}=await import('node:fs')
  renameSync(join(dir,'old.sock'),stale)
  await new Promise(resolve=>first.close(resolve))
  assert.throws(()=>desktopPipe(dir),/not-running/)
  await listen(first,one)
  assert.equal(desktopPipe(dir),one)
  await listen(second,two)
  assert.throws(()=>desktopPipe(dir),/single-running-instance-required/)
  chmodSync(two,0o666)
  assert.equal(desktopPipe(dir),one)
 }finally{
  first.close();second.close();rmSync(dir,{recursive:true,force:true})
 }
})

test('Browser Use and Computer Use share one Desktop handoff but each needs its own interaction',async()=>{
 const {goalAcceptanceSurface,goalUISurfaces}=await import('../lib/autopilot.js')
 const title='请用 Codex Desktop 的 Browser Use 和 Computer Use 分别测试网页与原生应用'
 assert.equal(goalAcceptanceSurface('交给 Codex Desktop 用 Computer Use 实测'), 'desktop')
 assert.equal(goalAcceptanceSurface('测试网页上的表格筛选'), 'browser')
 assert.equal(goalAcceptanceSurface('用浏览器测试 GAP'), 'browser')
 assert.equal(goalAcceptanceSurface('运行 gap_probes 并整理实验报告'),null)
 assert.equal(goalAcceptanceSurface('只做单测，无需 Computer Use'),null)
 assert.deepEqual(goalUISurfaces('用 Codex Desktop 做 Browser Use 验收'),['browser'])
 assert.deepEqual(goalUISurfaces('用 Browser Use 测试，不需要 Computer Use'),['browser'])
 assert.deepEqual(goalUISurfaces(title),['browser','desktop'])
 const {desktopPrompt}=await import('../lib/codex-review.js')
 const prompt=desktopPrompt({title,root:'/work',surface:'browser'},[{path:'main.js'}])
 assert.match(prompt,/内置浏览器/)
 assert.match(prompt,/原生应用窗口/)
 const op=(id,code,data)=>({id,type:'mcpToolCall',server:'cua_repl',tool:'js',status:'completed',arguments:{code},result:{content:data?[{type:'image',data}]:[]}})
 const flow=(n,init)=>[op(n+'0',init),op(n+'1','await view.getScreenshot()','YmVmb3Jl'),op(n+'2','await view.click()'),op(n+'3','await view.getScreenshot()','YWZ0ZXI=')]
 const browser=flow('b','await cua.createBrowserTab("iab",url,{visible:true})')
 const desktop=flow('d','await cua.getApp(app)')
 const check=items=>desktopVerdict({id:'one',items},'browser','通过，完成了主流程。',title)
 assert.equal(check(browser).reviewStatus,'incomplete')
 assert.equal(check(desktop).reviewStatus,'incomplete')
 assert.equal(check([...browser,...desktop]).reviewStatus,'no-findings')
 assert.deepEqual(check([...browser,...desktop]).uiEvidence.map(e=>e.surface),['browser','desktop'])
})
