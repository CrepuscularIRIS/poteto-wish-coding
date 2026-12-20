import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {teamPrompt,methodLabels,taskFocus,selectMethods} from '../lib/poteto.js'
import {teamId} from '../lib/wish-teams.js'
const {rules}=JSON.parse(readFileSync(new URL('../lib/pstack.json',import.meta.url)))
const fixture=t=>{
 const cwd=mkdtempSync(join(tmpdir(),'poteto-flow-'))
 t.after(()=>rmSync(cwd,{force:true,recursive:true}))
 const user=text=>({type:'user/message',data:{source:{kind:'user'},content:text}})
 const events=[user('帮我做一个自动化任务，不要反复问我')]
 const captain={id:'lead',header:{cwd,agentPreset:'wish-teams'},snapshotEvents:()=>events}
 const id=teamId(captain),dir=join(cwd,'.agent-teams',id)
 mkdirSync(dir,{recursive:true})
 const task={id:'t1',attemptId:'a',assignee:'develop',subject:'修复导出失败',status:'in_progress'}
 const save=()=>writeFileSync(join(dir,'team.json'),JSON.stringify({id,captainSessionId:'lead',tasks:[task],members:[{name:task.assignee,id:'s',writeRoot:'ui'}]}))
 const prompt=(proof,role=task.assignee)=>{
  save()
  const s={id:'s',header:{cwd,parentSession:'lead'},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+id+':'+role}}]}
  return teamPrompt(s,false,proof)
 }
 return {task,save,captain,events,user,prompt}
}

test('captain clarifies silently, keeps permission boundaries and follows actual task outcomes',t=>{
 const {captain,save,events,user,task}=fixture(t)
 const start=teamPrompt(captain)
 assert.match(start,/trigger, inputs, exceptions/)
 assert.doesNotMatch(start,/interview me|Ask one question at a time|ask about that one difference/i)
 save()
 assert.match(teamPrompt(captain),/integration point/)
 task.status='failed';save()
 assert.match(teamPrompt(captain),/first unmet|first failed/i)
 task.status='completed';task.output='checked';save()
 assert.ok(teamPrompt(captain).includes(rules['principle-outcome-oriented-execution'].prompt))
 events.push(user('简单解释一下并发是什么意思'))
 assert.doesNotMatch(teamPrompt(captain),/trigger, inputs, exceptions/)
 events.push({type:'goal/change',data:{goal:{id:'g',phase:'paused'}}})
 assert.ok(teamPrompt(captain).includes(rules['pause-safely'].prompt))
})

test('workflow changes only for current owned attempts and keeps actual failures visible',t=>{
 const {prompt,task}=fixture(t)
 const steps=[]
 const proof={attempt:'a',state:'pending',edits:1,unresolved:new Map()}
 assert.ok(prompt().includes(rules['bug-fix'].prompt))
 assert.ok(prompt(proof).includes(rules['principle-prove-it-works'].prompt))
 methodLabels(prompt(proof),steps)
 proof.unresolved.set('id',1)
 assert.match(prompt(proof),/first failing boundary/)
 methodLabels(prompt(proof),steps)
 assert.match(prompt({...proof,timeouts:new Set(['id'])}),/over-budget command/)
 proof.unresolved.set('id',2)
 assert.match(prompt(proof),/Challenge the shared premise/)
 methodLabels(prompt(proof),steps)
 methodLabels(prompt(proof),steps)
 assert.match(prompt({...proof,state:'ready'}),/Challenge the shared premise/)
 assert.doesNotMatch(prompt({...proof,attempt:'old'}),/Challenge the shared premise/)
 assert.doesNotMatch(prompt(proof,'build'),/Challenge the shared premise/)
 proof.unresolved.clear()
 const closed=prompt({...proof,state:'ready',checks:1})
 assert.ok(closed.includes(rules.worker.prompt))
 assert.equal(methodLabels(closed,steps)[0],'改后验证 → 定位失败 → 重复失败纠偏 → 交接证据')
 assert.equal(methodLabels(closed)[0],'交接证据')
 task.assignee='verify';task.subject='独立审查';task.kind='review'
 assert.ok(prompt().includes(rules['principle-test-behavior-not-implementation'].prompt))
 task.assignee='planner'
 assert.ok(prompt().includes(rules['multi-phase-plan'].prompt))
 task.assignee='visual'
 assert.ok(prompt().includes(rules['visual-parity'].prompt))
})

test('routing respects labels, handles common requests and does not expose input as instructions',t=>{
 const {task,prompt}=fixture(t)
 task.subject='[p:prototype] [p:sharpen] [p:tdd] 试做交互 PRIVATE'
 task.acceptance=['加载时间低于基线，不能改变已发布接口']
 const result=prompt()
 assert.doesNotMatch(result,/PRIVATE/)
 for(const id of ['prototype','sharpen','tdd'])assert.ok(result.includes(rules[id].prompt))
 assert.ok(Object.values(rules).filter(r=>result.includes(r.prompt)).length<=3)
 assert.ok(taskFocus('build',{subject:'清理冗余注释'}).includes('comments'))
 assert.ok(taskFocus('build',{subject:'精简重复代码'}).includes('simplify'))
 assert.equal(selectMethods('build','debug latency regression')[0],'perf-issue')
 assert.deepEqual(selectMethods('build','debugger'),[])
 assert.ok(methodLabels(result).includes('补齐专家细节'))
})

test('the handbook indexes every role rule, source and Leo entry, with stable phase assignments',()=>{
 const html=readFileSync(new URL('../../docs/POTETO.html',import.meta.url),'utf8')
 const {list,phases}=JSON.parse(html.split('<script id="data" type="application/json">')[1].split('</script>')[0])
 assert.equal(list.length,198)
 assert.equal(list.filter(x=>x.method).length,57)
 assert.equal(list.filter(x=>x.group==='leo').length,24)
 assert.equal(list.filter(x=>x.hash).length,90)
 for(const entry of list)assert.ok(phases[entry.phase],entry.id)
 for(const [id,r] of Object.entries(rules)){
  const entry=list.find(x=>x.id===id)
  assert.equal(entry.prompt,r.prompt)
  assert.equal(entry.hash,r.hash)
  assert.ok(r.roles.some(role=>r.match.some(w=>selectMethods(role,w).includes(id))),id)
 }
})

test('Desktop acceptance stays singular and asks for observable disproof',async()=>{
 const {desktopPrompt}=await import('../lib/codex-review.js')
 const text=desktopPrompt({surface:'browser',title:'导入表格',root:'/fixture'},[{path:'app.html'}])
 assert.match(text,/只做一次/)
 assert.match(text,/预期、实测/)
 assert.match(text,/边界情况/)
 assert.match(text,/Browser Use/)
})
