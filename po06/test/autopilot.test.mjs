import test from 'node:test'
import assert from 'node:assert/strict'
import {signalRequest,recheckPlan,WORKFLOW} from '../lib/autopilot.js'
import {withAdvisorWorkflow} from '../lib/advisor-workflow.js'
import {runIndependentProbe} from '../lib/advisor-investigation.js'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const obs=(seq,text,isError)=>({type:'tool/ptc-dispatch',seq,data:{arguments:{command:text},content:[{type:'text',text}],isError}})
test('two unrelated failures or missing experiment never escalate the active Goal',()=>{
 const events=[obs(1,'failure check_a',true),obs(2,'failure check_b',true),obs(3,'failure check_a',true),obs(4,'observed clock advances twice',false)]
 const q={kind:'recover',question:'Which milestone to revisit?',decision:'Choose rollback point',check:'check_a',premise:'Clock advances once',failures:[1,2],experiment:4,consequence:'Original replay assumption failed'}
 const goal={phase:'active'},failed=e=>e.data.isError
 assert.ok(signalRequest(q,events,goal,failed).error)
 q.failures=[1,3];assert.ok(signalRequest(q,events,null,failed).error)
 assert.match(signalRequest(q,events,goal,failed).observation,/twice/)
 assert.ok(signalRequest({...q,experiment:1},events,goal,failed).error)
})
test('rechecks bind a prior receipt, open issues and a changed inspected file',()=>{
 const before={id:'one',sources:[{path:'main.js',sha256:'a'}],pending:['retry behavior']}
 assert.ok(recheckPlan(before,'other',['main.js'],()=> 'b').error)
 assert.ok(recheckPlan(before,'one',['main.js'],()=> 'a').error)
 assert.deepEqual(recheckPlan(before,'one',['main.js'],()=> 'b').pending,before.pending)
 assert.ok(recheckPlan({...before,pending:[]},'one',['main.js'],()=> 'a').error)
 assert.ok(recheckPlan({...before,pending:[]},'one',['main.js'],()=> 'b').versions.length)
 const ui={...before,reviewStatus:'incomplete',uiEvidence:[{ref:'probe:1'}]}
 assert.ok(recheckPlan(ui,'one',['main.js'],()=>'a').evidenceRecheck)
 assert.equal(recheckPlan({...ui,evidenceRecheck:true},'one',['main.js'],()=>'a').error,'reviewed-version-unchanged')
 assert.equal(recheckPlan({...ui,reviewStatus:'findings'},'one',['main.js'],()=>'a').error,'reviewed-version-unchanged')
 assert.ok(recheckPlan(before,'one',['new-evidence.txt'],()=> 'c').versions.length)
})
test('strict Worker prompt omits legacy methodology and disappears when disabled',()=>{
 const pol={injectPacket:true,advisor:true}
 const text=withAdvisorWorkflow('original',pol,'','',WORKFLOW)
 assert.match(text,/autopilot_signal/);assert.equal(text,WORKFLOW+'\n\noriginal')
 assert.equal(withAdvisorWorkflow('original',{...pol,advisor:false},'','',WORKFLOW),'original')
})
test('review probe only mounts named files and fails closed for unconfigured desktop',async()=>{
 const root=mkdtempSync(join(tmpdir(),'autopilot-probe-'))
 try{
  writeFileSync(join(root,'source.txt'),'actual');writeFileSync(join(root,'other.txt'),'private')
  const run={root,depth:'full',enabled:true,trace:[]}
  const args={inputs:['source.txt'],script:'test "$(cat source.txt)" = actual && test ! -e other.txt && ! touch /workspace/new-file',description:'isolated inputs'}
  assert.equal((await runIndependentProbe({...run,depth:'lite'},args)).ok,false)
  const r=await runIndependentProbe(run,args)
  if(r.launched)assert.equal(r.exitCode,0);else assert.equal(r.completed,false)
  assert.equal((await runIndependentProbe(run,{...args,surface:'desktop'})).completed,false)
 }finally{rmSync(root,{recursive:true,force:true})}
})

test('desktop and browser Goal acceptance requires a user-facing interaction in the objective',async()=>{
 const {goalAcceptanceSurface}=await import('../lib/autopilot.js')
 assert.equal(goalAcceptanceSurface('Linux 与 Windows 可安装，主路径需要可复现的界面反馈。'),'desktop')
 assert.equal(goalAcceptanceSurface('Click the settings control on the web page.'),'browser')
 assert.equal(goalAcceptanceSurface('Compile the CLI and run unit tests on Windows.'),null)
})

test('UI evidence follows requested Chinese interactions, ignoring negations and incidental OS names',async()=>{
 const {goalAcceptanceSurface}=await import('../lib/autopilot.js')
 assert.equal(goalAcceptanceSurface('网页点击提交并确认成功'),'browser')
 assert.equal(goalAcceptanceSurface('Windows 桌面点击按钮并确认弹窗消失'),'desktop')
 assert.equal(goalAcceptanceSurface('在 Windows 上用浏览器验收网页'),'browser')
 assert.equal(goalAcceptanceSurface('仅修改 Windows 文档，不做桌面验收'),null)
})

test('release binaries are fingerprinted without widening the normal material limit',async()=>{
 const {captureReviewSubjects,reviewSubjectsCurrent,artifactHash}=await import('../lib/advisor-subjects.js')
 const root=mkdtempSync(join(tmpdir(),'release-'))
 try{
  const path='release.AppImage',opts={enabled:true,root}
  writeFileSync(join(root,path),Buffer.alloc(3*1024*1024))
  assert.equal(captureReviewSubjects([path],opts).ok,false)
  const x=captureReviewSubjects([path],{...opts,large:true})
  assert.equal(x.ok,true)
  assert.equal(reviewSubjectsCurrent(x.subjects,opts),true)
  const r=await runIndependentProbe({...opts,depth:'full',trace:[]},{inputs:[path],script:'test -s release.AppImage',description:'verify binary'})
  if(r.completed)assert.equal(r.inputs[0].sha256,x.subjects[0].sha256)
  writeFileSync(join(root,path),'replacement')
  assert.equal(reviewSubjectsCurrent(x.subjects,opts),false)
  assert.equal(artifactHash(root,'../private'),null)
 }finally{rmSync(root,{recursive:true,force:true})}
})

test('player experience is distinct from research about game code',async()=>{
 const {goalAcceptanceSurface}=await import('../lib/autopilot.js')
 assert.equal(goalAcceptanceSurface('实现一款可玩的网页游戏'),'browser')
 assert.equal(goalAcceptanceSurface('验收 Windows 桌面游戏的存档流程'),'desktop')
 assert.equal(goalAcceptanceSurface('逐仓做代码级事件拆解，记录 tick 与玩家交互钩子，输出 Markdown 研究报告'),null)
 assert.equal(goalAcceptanceSurface('只做算法，不做桌面验收'),null)
 assert.match(WORKFLOW,/3D blockout/)
 assert.doesNotMatch(WORKFLOW,/recheckOf/)
})
