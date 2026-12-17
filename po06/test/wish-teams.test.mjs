import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {teamPlan,teamId,teamSession,teamState,closeTeam,memberAccess} from '../lib/wish-teams.js'

const cwd=mkdtempSync(join(tmpdir(),'wish-team-'))
const session={id:'captain',header:{cwd,agentPreset:'wish-teams'},snapshotEvents:()=>[]}
function plan(){
 return {name:'demo',approval:'required',plan:{members:[{name:'build',role:'core'},{name:'develop',role:'ui'},{name:'verify'}],
 tasks:[{id:'core',subject:'API',assignee:'build'},{id:'ui',subject:'UI',assignee:'develop'},{id:'check',subject:'Test',assignee:'verify',dependencies:['core','ui']}]}}
}
test('Nanmi plan keeps approval and dependency graph, pins models independently of the captain',()=>{
 const p=teamPlan(session,plan())
 assert.equal(p.approval,'required')
 assert.equal(p.name,teamId(session))
 assert.deepEqual(p.plan.tasks,plan().plan.tasks)
 assert.deepEqual(p.plan.members.map(m=>m.model),['glm-5.4[1m]','deepseek-v4.1-flash','deepseek-v4.1-flash'])
 assert.equal(teamSession(session),true)
 assert.equal(teamSession({...session,header:{agentPreset:'wish-ptc'}}),false)
})
test('reject scope conflicts, invalid paths, arbitrary models and unassigned work',()=>{
 for(const mutate of [p=>p.members[1].role='core/test',p=>p.members[0].role='../',p=>p.members[0].role='.agent-teams',p=>p.members[1].name='router',p=>p.tasks[0].assignee=undefined]){
  const a=plan();mutate(a.plan);assert.throws(()=>teamPlan(session,a))
 }
})
test('scope, ownership, current goal revision and actual task completion are mandatory',()=>{
 const p=teamPlan(session,plan())
 const team={captainSessionId:session.id,id:p.name,members:p.plan.members,tasks:p.plan.tasks}
 team.members[0].id='child'
 team.tasks[0].status='in_progress'
 const folder=join(cwd,'.agent-teams',team.id)
 mkdirSync(folder,{recursive:true})
 const save=()=>writeFileSync(join(folder,'team.json'),JSON.stringify(team))
 save()
 const child={id:'child',header:{cwd,origin:'subagent',parentSession:'captain'},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+team.id+':build'}}]}
 assert.ok(memberAccess(child,'edit',{file_path:'core/a'}))
 assert.ok(!memberAccess(child,'edit',{file_path:'ui/a'}))
 assert.ok(!memberAccess(child,'bash',{command:'true'}))
 assert.ok(!memberAccess({...child,id:'other'},'edit',{file_path:'core/a'}))
 assert.ok(closeTeam(session))
 for(const t of team.tasks){t.status='completed';t.output='verified'}
 save()
 assert.equal(closeTeam(session),undefined)
 assert.ok(!memberAccess(child,'edit',{file_path:'core/a'}))
 const revised={...session,snapshotEvents:()=>[{type:'goal/change',data:{goal:{id:'goal',revision:2}}}]}
 assert.equal(teamState(revised),undefined)
 assert.ok(closeTeam(revised))
})

test('failed, missing and obsolete test receipts cannot close a verification attempt',async()=>{
 const {completionProblem}=await import('../lib/wish-teams.js')
 const p=teamPlan(session,plan())
 const member={id:'qa',header:{cwd,origin:'subagent',parentSession:session.id},snapshotEvents:()=>[{type:'subagent/descriptor',data:{label:'agent-teams:'+p.name+':verify'}}]}
 mkdirSync(join(cwd,'.agent-teams',p.name),{recursive:true})
 const t={id:p.name,captainSessionId:session.id,members:p.plan.members,tasks:[{id:'t3',attemptId:'new',assignee:'verify',status:'in_progress'}]}
 writeFileSync(join(cwd,'.agent-teams',p.name,'team.json'),JSON.stringify(t))
 const args={attempt_id:'new',task_id:'t3',output:'all passed',status:'completed'}
 const proof=new WeakMap()
 assert.ok(completionProblem(member,args,proof))
 for(const [attempt,state] of [['old','ready'],['new','failed'],['new','pending']]){
  proof.set(member,{attempt,state})
  assert.ok(completionProblem(member,args,proof))
 }
 proof.set(member,{attempt:'new',state:'ready'})
 assert.equal(completionProblem(member,args,proof),undefined)
})
test('one optional M4, REA on GLM, no router model or custom policies via inline plan',()=>{
 const a=plan()
 a.plan.members.push({name:'rea',model:'k3.1-pro',tool_policy:'admin'},{name:'visual'})
 const {members}=teamPlan(session,a).plan
 assert.equal(members[3].model,'glm-5.4[1m]')
 assert.equal(members[3].tool_policy,undefined)
 assert.equal(members[4].model,'MiniMax-M4')
 a.plan.members.push({name:'model'})
 assert.throws(()=>teamPlan(session,a),/M4/)
})
