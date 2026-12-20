// Policy only. AgentTeams owns task state, dependencies, attempts, delivery and recovery.
import {createHash} from 'node:crypto'
import {readFileSync,statSync,lstatSync,mkdirSync,writeFileSync,renameSync} from 'node:fs'
import {homedir} from 'node:os'
import {join,isAbsolute,dirname} from 'node:path'
import {canRead,canEdit,checkedPath,contains,projectRoot} from './wish-scope.js'

const routes={planner:'k3.1-pro',build:'glm-5.4[1m]',rea:'glm-5.4[1m]',develop:'deepseek-v4.1-flash',scout:'deepseek-v4.1-flash',verify:'deepseek-v4.1-flash',investigate:'deepseek-v4.1-flash',recover:'deepseek-v4.1-flash',visual:'MiniMax-M4',model:'MiniMax-M4',rescue:'MiniMax-M4',relief:'MiniMax-M4'}
export const teamLimit=30
export const memberNaming='Use '+Object.keys(routes).join(', ')+' with optional numeric suffixes (investigate1, investigate2). Put the topic in role.'
export const writer=r=>r==='build'||r==='develop'||r==='relief'
// File capabilities are separate from delivery roles. Writing a plan or
// independent probe must not enqueue review of the reviewer.
export const workspaceRole=r=>writer(r)||['planner','scout','investigate','recover','verify'].includes(r)
const workArea='.wish-work'
export const memberOutput=(member,m)=>member?.writeRoot??(writer(m.role)?member?.role:workArea+'/'+m.id+'/'+m.name)
const assetRole=r=>r==='visual'||r==='model'
const specialty=r=>assetRole(r)||r==='rescue'||r==='relief'
const role=name=>name?.replace(/[0-9]+$/,'')
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,24)
const events=s=>s?.snapshotEvents?.()||[]
export function teamId(session){
 const changes=events(session).filter(e=>e.type==='goal/change')
 const goal=changes.at(-1)?.data.goal
 const id=g=>'wish-'+hash([session.id,g?.id,g?.revision])
 // AgentTeams keeps one board per captain through edits. Keep its ownership
 // checks attached too. A changed objective still needs fresh evidence.
 for(let i=changes.length-1;i>0;i--){
  const current=changes[i].data,prior=changes[i-1].data.goal
  if(!['block','pause','resume','unblock','edit'].includes(current.operation)||!goal?.id||prior?.id!==goal.id||current.goal?.id!==goal.id)break
  if(lstatSync(safeRoot(session.header.cwd,id(current.goal)),{throwIfNoEntry:false}))return id(current.goal)
  if(lstatSync(safeRoot(session.header.cwd,id(prior)),{throwIfNoEntry:false}))return id(prior)
 }
 return id(goal)
}
export function teamMember(s){
 if(!s?.header?.parentSession)return
 const label=events(s).find(e=>e.type==='subagent/descriptor')?.data?.label
 const match=/^agent-teams:(wish-[0-9a-f]{24}):(.+)$/.exec(label)
 if(match)return {id:match[1],name:match[2],role:role(match[2])}
}
export function teamSession(s){
 if(!s||s.header?.origin==='subagent'||s.header?.parentSession)return false
 return ['wish-teams','wish-ptc'].includes(events(s).findLast(e=>e.type==='agent-preset/selected')?.data.agentPreset||s.header?.agentPreset)
}
function safeRoot(cwd,id){
 const base=projectRoot(cwd)
 for(const path of [join(base,'.agent-teams'),join(base,'.agent-teams',id),join(base,'.agent-teams',id,'team.json')]){
  if(lstatSync(path,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Unsafe AgentTeams state path')
 }
 return join(base,'.agent-teams',id,'team.json')
}
// Only unambiguous legacy path tokens may act as grants. Never search prose for a directory.
function writeRoot(cwd,m){
 const legacy=!Object.hasOwn(m,'writeRoot')
 const value=legacy?m.role:m.writeRoot
 if(role(m.name)==='relief'&&(legacy||!value||value==='.'||value==='./'))throw Error('M4 relief needs a dedicated writeRoot below the project root')
 if(value==='.'&&role(m.name)==='verify')throw Error('Use a separate review directory')
 if(value==='.')return '.'
 const invalid=()=>Error('Set writeRoot to one relative path, e.g. "citadel/". Keep the description in role.')
 if(typeof value!=='string'||!value.trim()||value!==value.trim()||isAbsolute(value)||
    /[，；。：,;:\n\r]/u.test(value)||legacy&&(!/^[\w.@+/-]+$/.test(value)||/^(writer|engineer|developer|implementer|build|develop|worker)$/i.test(value)))throw invalid()
 const path=checkedPath(cwd,value)
 if(contains(workArea,path))throw invalid()
 return path
}
function within(root,path){return root==='.'||contains(root,path)}
function assignment(cwd,members,task){
 const m=members.find(x=>x.name===task.assignee&&x.status!=='removed')
 if(!m||!writer(role(m.name))){
  if(['implementation','repair'].includes(task.kind))throw Error('Assign implementation and repair to build, develop or scoped relief. Use recover for diagnosis.')
  return
 }
 const root=writeRoot(cwd,m)
 for(const path of task.inScope||[]){
  const file=path==='./'||path==='.'?'.':checkedPath(cwd,path)
  if(!within(root,file))throw Error('Task inScope exceeds '+m.name+' writeRoot '+root+'. Split the task or choose the correct owner.')
 }
}
function taskPermits(cwd,task,file){
 const matches=pattern=>{
  if(pattern==='./'||pattern==='.')return true
  const path=checkedPath(cwd,pattern)
  return pattern.endsWith('/')?contains(path,file):path===file
 }
 if(file.split('/').includes('secrets')||file.split('/').at(-1).startsWith('id_rsa'))return false
 return (!task.inScope?.length||task.inScope.some(matches))&&!task.outOfScope?.some(matches)
}
function scopes(cwd,members){
 members=members.filter(m=>m.status!=='removed')
 const roots=new Map()
 if(members.length>teamLimit)throw Error('Up to '+teamLimit+' members per team. Assign additional tasks to existing members.')
 let assets=0,planners=0
 for(const m of members){
  const r=role(m.name)
  if(!Object.hasOwn(routes,r)||!/^([a-z]+)\d*$/.test(m.name))throw Error(memberNaming)
  if(r==='planner'&&++planners>1)throw Error('Use one Kimi planner and reuse it for later decisions')
  if(specialty(r)&&++assets>1)throw Error('Use only one M4 specialist')
  if(!workspaceRole(r)){
   if(m.writeRoot!==undefined)throw Error('This role is read-only for project files')
   continue
  }
  if(!writer(r)&&m.writeRoot===undefined)continue
  let root
  try{root=writeRoot(cwd,m)}catch(err){
   // Old, already-spawned members may have only a prose role. They have
   // no grant, but must not block unrelated writers or team recovery.
   if(r!=='relief'&&m.id&&!Object.hasOwn(m,'writeRoot'))continue
   throw err
  }
  if([...roots.values()].some(path=>within(path,root)||within(root,path)))throw Error('Assign disjoint writer paths via writeRoot')
  roots.set(m.name,root)
 }
 return roots
}
function routedMember(cwd,m){
 const {name}=m
 const r=role(name)
 if(!Object.hasOwn(routes,r))throw Error(memberNaming)
 if(!workspaceRole(r)&&m.writeRoot!==undefined)throw Error('This role is read-only for project files')
 return {name,role:m.role?.trim()||r,...(writer(r)||m.writeRoot!==undefined)&&{writeRoot:writeRoot(cwd,m)},provider:'litellm',model:routes[r],...(!specialty(r)&&{reasoning_effort:'high'})}
}
// Check the resulting roster under AgentTeams' own write lock, including UI mutations.
export function validateTeam(root,team){
 if(!/^wish-[0-9a-f]{24}$/.test(team.id))throw Error('Invalid Wish team id')
 const cwd=dirname(root)
 safeRoot(cwd,team.id)
 scopes(cwd,team.members)
 for(const task of team.tasks||[]){
  if(['pending','claimed','in_progress'].includes(task.status))assignment(cwd,team.members,task)
 }
 for(const m of team.members){
  if(m.status==='removed')continue
  if(m.provider!=='litellm'||m.model!==routes[role(m.name)]||m.toolPolicy||m.executionPrompt)
   throw Error('Member name determines model, tools and instructions')
 }
}
export function teamArguments(s,tool,args){
 // Upstream accepts evidence_note only after termination. Preserve observations
 // submitted together with an active member's own closing report.
 if(tool==='agent_teams_update_task'&&['completed','failed'].includes(args.status)&&
    args.attempt_id&&args.output?.trim()&&args.evidence_note?.trim()){
  const m=teamMember(s)
  const task=m&&teamState(s,m)?.tasks.find(t=>t.id===args.task_id&&t.assignee===m.name&&t.attemptId===args.attempt_id)
  if(task?.status==='in_progress'){
   const {evidence_note,...update}=args
   return {...update,output:args.output+'\n'+evidence_note}
  }
 }
 if(tool==='agent_teams_create'){
  const result=teamPlan(s,args)
  if(result.approval==='automatic'&&result.plan.tasks.some(delivery)&&
     events(s).findLast(e=>e.type==='goal/change')?.data.goal?.phase!=='active')
   throw Error('Create the whole delivery Goal once before assigning writers. Keep the same Goal through review and integration.')
  return result
 }
 if(tool==='agent_teams_add_member'){
  const member=routedMember(s.header.cwd,args)
  scopes(s.header.cwd,[member])
  return member
 }
 if(tool==='agent_teams_edit_plan'){
  const operations=args.operations.map(op=>{
   if(op.action==='update_member'){
    if(Object.keys(op).some(k=>!['action','member_name','role','writeRoot'].includes(k)))throw Error('Change role or writeRoot only. Routes are fixed by member name.')
    if(Object.hasOwn(op,'writeRoot')){
     if(!workspaceRole(role(op.member_name)))throw Error('This role is read-only for project files')
     return {...op,writeRoot:writeRoot(s.header.cwd,{...op,name:op.member_name})}
    }
   }
   if((op.action==='add_task'||op.assignee!==undefined)&&!op.assignee?.trim())throw Error('Assign one named member')
   return op
  })
  return {...args,operations}
 }
 if(['agent_teams_create_task','agent_teams_reassign_task'].includes(tool)){
  const assignee=args.assignee?.trim()
  if(!assignee||assignee==='captain')throw Error('Assign one named worker')
  const team=teamState(s)
  const task=tool==='agent_teams_create_task'?args:team?.tasks.find(t=>t.id===args.task_id)
  if(tool==='agent_teams_reassign_task'&&!task)throw Error('No matching task on this Goal board. Read agent_teams_status before reassigning.')
  if(task&&team)assignment(s.header.cwd,team.members,{...task,assignee})
 }
 if(tool==='agent_teams_remove_member'){
  const t=teamState(s)
  if(!t||t.tasks.some(x=>x.assignee===args.name?.trim()&&['pending','claimed','in_progress'].includes(x.status)))throw Error('Reassign unfinished work before removing a member')
 }
 return args
}
// This module also runs in the standalone scheduler. Do not use worker mail,
// synthetic continuation messages or generated plans as user authorization.
function planApproval(s){
 const user=events(s).findLast(e=>e.type==='user/message'&&e.data?.source?.kind==='user')
 const content=user?.data.content
 const text=(Array.isArray(content)?content.filter(x=>x.type==='text').map(x=>x.text).join(' '):String(content||'')).trim()
 const intent=text.replace(/(?:不用|不要|无需|不必)(?:再)?(?:等我(?:确认|批准|审核)?|问我|我(?:审批|确认|批准))|(?:do not|don't) wait for (?:my )?approval/gi,'')
 const hold=/等(?:待)?我(?:先|的|同意|审核|批准|确认|审阅|看|说|回复|决定|通过)|由我(?:批准|确认|审核)|先.{0,6}(?:给我看|让我看|发我|展示|讨论|列|出).{0,8}(?:计划|方案)|先(?:给我|做|写|提供|制定|看)(?:一个|下|一下)?(?:计划|方案)|只.{0,4}(?:计划|方案)|(?:批准|确认|同意|审阅|审核)后再|暂不(?:执行|动手|开始|修改|实施)|不要(?:执行|动手|开始|改动|修改)|先别|先问我再/
 const review=/plan only|before (?:you )?(?:start|implement|execute)|wait for (?:my )?(?:approval|confirmation)|(?:do not|don't) (?:start|implement|execute)|(?:show|send) me (?:the |a )?plan/i
 if(!text||hold.test(intent)||review.test(intent))return 'required'
 if(/[?？]$/.test(text)&&!/(?:请|帮我|执行|修复|实现|继续开发|直接做|开发并|搭建|please|implement|fix)/i.test(text))return 'required'
 return 'automatic'
}
// Seed plans only support ordinary tasks. Cover a batch once, including indirect
// dependencies. A later delivery must never be attached behind its own gate.
const open=t=>['pending','claimed','in_progress'].includes(t.status)
const ordinary=t=>!t.kind||t.kind==='work'
const delivery=t=>ordinary(t)&&(writer(role(t.assignee))||role(t.assignee)==='model')
const reviewBrief='[verify] Inspect the delivered files against the original constraints. Reuse valid evidence and run the smallest independent wish_test that could disprove the result. Report concrete gaps or the checks passed, with deliverable paths. Write independent tests or reports only in your own directory. Leave the reviewed files unchanged. No Desktop acceptance.'
function upstream(tasks,task){
 const byId=new Map(tasks.map(t=>[t.id,t]))
 const ids=new Set(task.dependencies)
 for(const id of ids)for(const dep of byId.get(id)?.dependencies||[])ids.add(dep)
 return ids
}
function uncovered(tasks,sources){
 const remaining=new Set(sources.map(t=>t.id))
 for(const t of tasks){
  if(role(t.assignee)!=='verify'||!ordinary(t)||['cancelled','failed'].includes(t.status))continue
  for(const id of upstream(tasks,t))remaining.delete(id)
 }
 return [...remaining]
}
export function reviewSlot(team,task,limit=teamLimit){
 if(!delivery(task)&&!['implementation','repair'].includes(task.kind))return
 const active=team.members.filter(m=>m.status!=='removed')
 if(active.some(m=>role(m.name)==='verify'&&!m.stopping))return
 if(active.length>=Math.min(teamLimit,limit))throw Error('Reserve one slot for verify when planning delivery work.')
 let name='verify'
 for(let n=2;team.members.some(m=>m.name===name);n++)name='verify'+n
 return {name,role:'Independent delivery review',provider:'litellm',model:routes.verify,reasoningEffort:'high'}
}
function seedReview(cwd,members,tasks){
 const dependencies=uncovered(tasks,tasks.filter(delivery))
 if(!dependencies.length)return tasks
 let reviewer=members.find(m=>role(m.name)==='verify')
 if(!reviewer){
  if(members.length>=teamLimit)throw Error('Reserve one slot for verify when planning delivery work.')
  reviewer=routedMember(cwd,{name:'verify',role:'Independent delivery review'})
  members.push(reviewer)
 }
 let id='wish-review'
 while(tasks.some(t=>t.id===id))id+='-1'
 return [...tasks,{id,subject:'DS · 独立交付审查',assignee:reviewer.name,dependencies,description:reviewBrief}]
}

// Called under the native update_task lock, before the scheduler sees a
// successful transition. No timers or additional captain tool calls.
export function scheduleReview(team,source){
 if(source.status!=='completed')return
 const tasks=team.tasks
 const formal=['implementation','repair'].includes(source.kind)
 if(!formal&&!delivery(source))return
 if(formal&&tasks.some(t=>t.kind==='review'&&t.reviewedTaskId===source.id&&t.status!=='cancelled'))return
 const dependencies=formal?[source.id]:uncovered(tasks,[source,...tasks.filter(t=>delivery(t)&&open(t))])
 if(!dependencies.includes(source.id))return
 if(formal){
  for(const v of tasks){
   if(v.kind!=='verification'||!open(v))continue
   const parents=upstream(tasks,v)
   if(parents.has(source.id)&&!tasks.some(i=>i.kind==='integration'&&parents.has(i.id)))dependencies.push(v.id)
  }
 }
 const reviewers=team.members.filter(m=>role(m.name)==='verify'&&m.status!=='removed'&&!m.stopping)
 const load=m=>tasks.filter(t=>open(t)&&t.assignee===m.name).length
 const reviewer=reviewers.sort((a,b)=>load(a)-load(b))[0]
 if(!reviewer)throw Error('Add a separate verify member for independent review.')
 const now=Date.now()
 const gate={id:'t'+(team.taskSeq+1),status:'pending',attempt:0,assignee:reviewer.name,
  subject:formal?'DS · Review '+source.id:'DS · 独立交付审查',description:reviewBrief,
  dependencies,createdAt:now,updatedAt:now,kind:formal?'review':'work'}
 if(formal){
  Object.assign(gate,{reviewedTaskId:source.id,objective:source.objective||source.subject,
   acceptance:source.acceptance?.length?[...source.acceptance]:[source.subject],round:1})
  for(const t of tasks){
   if(t.kind==='integration'&&t.status==='pending'&&upstream(tasks,t).has(source.id)){
    t.dependencies.push(gate.id)
    t.updatedAt=now
   }
  }
 }
 team.taskSeq++
 tasks.push(gate)
 return gate
}

// A blocked DAG, failure or the final settlement must reach the captain.
function unresolvedFailure(tasks){
 const failures=tasks.filter(t=>t.status==='failed')
 if(!failures.length)return false
 const repairs=verifiedRepairs(tasks)
 return failures.some(t=>!covered(t,tasks,repairs))
}
export function quietProgress(team){
 if(!team||team.halted||team.escalated||team.phase==='staged'||unresolvedFailure(team.tasks))return false
 return team.tasks.some(t=>open(t)&&!t.reassigning&&team.members.some(m=>m.name===t.assignee&&!m.stopping&&m.status!=='removed')&&
  (t.status!=='pending'||(t.dependencies||[]).every(id=>team.tasks.some(d=>d.id===id&&d.status==='completed'))))
}

// The native driver waits for tree quiescence. A settlement turn cannot seal
// a Goal. Defer a clean finish only to the exact armed Goal on this board.
export function captainCanWait(team,agent){
 if(quietProgress(team))return true
 if(!team||team.halted||team.escalated||team.phase==='staged'||!team.tasks.length||
    team.tasks.some(t=>!['completed','failed'].includes(t.status))||unresolvedFailure(team.tasks)||!teamSession(agent?.session))return false
 try{
  const goal=agent.ctx?.get?.('goals')?.get(agent)
  const latest=events(agent.session).findLast(e=>e.type==='goal/change')?.data.goal
  return goal?.phase==='active'&&goal.activation==='armed'&&goal.id===latest?.id&&
   goal.revision===latest.revision&&team.id===teamId(agent.session)
 }catch{return false}
}

export function teamPlan(s,args){
 const plan=args.plan,name=teamId(s)
 safeRoot(s.header.cwd,name)
 if(!teamSession(s)||!plan?.tasks?.length||!plan.members?.length||args.profile)throw Error('Use one inline AgentTeams plan in Wish Teams')
 const members=plan.members.map(m=>routedMember(s.header.cwd,m))
 scopes(s.header.cwd,members)
 if(plan.tasks.some(t=>!members.some(m=>m.name===t.assignee)))throw Error('Assign each task to one named member')
 for(const task of plan.tasks)assignment(s.header.cwd,members,task)
 return {...args,name,approval:planApproval(s),plan:{...plan,members,tasks:seedReview(s.header.cwd,members,plan.tasks)}}
}
export function teamState(s,member){
 try{
  const id=member?.id||teamId(s)
  const data=JSON.parse(readFileSync(safeRoot(s.header.cwd,id),'utf8'))
  if(data.id===id&&data.captainSessionId===(member?s.header.parentSession:s.id))return data
 }catch{}
}
function evidenced(t){
 return t.status==='completed'&&t.output?.trim()&&!/^\s*BLOCKED\b/i.test(t.output)&&(!t.verdict||t.verdict==='pass')
}
// AgentTeams has already checked each sound verdict against the live workspace.
// A joint verification can be superseded by separate reviews only if every
// original branch has a full review, with no unaccounted files or attempt gaps.
function bindsTarget(review,target){
 return target?.status==='completed'&&review.kind==='review'&&review.status==='completed'&&review.verdict==='pass'&&
  review.assignee&&target.assignee&&review.assignee!==target.assignee&&review.reviewedTaskId===target.id&&
  target.attempt>0&&review.reviewedAttempt===target.attempt&&!review.reviewedGaps?.length&&!review.reviewedDuringDrift?.length&&
  target.changedPaths?.length&&target.changedPaths.every(path=>review.reviewedArtifacts?.some(a=>
   a.path===path&&a.present===true&&!a.unreadable&&/^[a-f0-9]{64}$/.test(a.sha256)))
}
export function splitVerificationReviews(team,prior,sound,issues){
 if(prior.kind!=='verification'||prior.dependencies?.length<2||!prior.reviewedArtifacts?.length||
    !issues.length||issues.some(i=>!i.path))return
 const byId=new Map(team.tasks.map(t=>[t.id,t]))
 const bound=new Set(),reviews=[]
 for(const id of prior.dependencies){
  const origin=byId.get(id)
  if(origin?.kind!=='implementation'||origin.status!=='completed'||!origin.changedPaths?.length)return
  const review=sound.findLast(candidate=>{
   if(!(candidate.createdAt>prior.updatedAt)||candidate.assignee===origin.assignee)return false
   let target=byId.get(candidate.reviewedTaskId)
   if(!bindsTarget(candidate,target))return false
   const seen=new Set()
   while(target?.kind==='repair'&&!seen.has(target.id)){
    seen.add(target.id)
    target=byId.get(target.sourceTaskId)
   }
   return target===origin&&origin.changedPaths.every(path=>candidate.reviewedArtifacts.some(a=>
    a.path===path&&a.present===true&&!a.unreadable&&/^[a-f0-9]{64}$/.test(a.sha256)))
  })
  if(!review)return
  reviews.push(review.id)
  for(const path of origin.changedPaths)bound.add(path)
 }
 if(prior.reviewedArtifacts.every(a=>bound.has(a.path))&&issues.every(i=>bound.has(i.path)))return reviews
}
function verifiedRepairs(tasks){
 const verified=new Set(),byId=new Map(tasks.map(t=>[t.id,t]))
 for(const pass of tasks){
  if(!evidenced(pass)||pass.verdict!=='pass'||!pass.assignee||
     !pass.acceptanceResults?.length||!pass.acceptanceResults.every(a=>a.status==='passed'&&a.evidence?.trim())||
     !pass.commandsRun?.some(c=>c.status==='passed'&&c.exitCode===0&&c.command?.trim()))continue
  const pending=new Set(pass.dependencies)
  const target=byId.get(pass.reviewedTaskId)
  if(target?.kind==='repair'&&bindsTarget(pass,target))pending.add(target.id)
  for(const id of pending){
   const task=byId.get(id)
   if(!task||!evidenced(task)||!(task.updatedAt<=pass.updatedAt))continue
   if(task.kind==='repair'&&task.assignee&&task.assignee!==pass.assignee)verified.add(task)
   for(const dep of task.dependencies||[])pending.add(dep)
   if(task.kind==='repair'&&task.sourceTaskId)pending.add(task.sourceTaskId)
  }
 }
 return [...verified]
}
function covered(failure,tasks,repairs){
 const later=repairs.filter(r=>r.updatedAt>failure.updatedAt)
 const findings=failure.findings||[]
 if(!findings.length)return later.some(r=>r.sourceTaskId===failure.id)
 return findings.every(f=>f.id&&later.some(r=>r.sourceFindingIds?.includes(f.id)&&(
  r.sourceTaskId===failure.id||r.findingSourceTaskIds?.includes(failure.id)||
  (failure.reviewedTaskId&&r.sourceTaskId===failure.reviewedTaskId&&f.file&&r.changedPaths?.includes(f.file)&&
   tasks.filter(t=>t.reviewedTaskId===failure.reviewedTaskId&&t.findings?.some(x=>x.id===f.id&&x.file===f.file)).length===1)||
  (!failure.reviewedTaskId&&tasks.filter(t=>t.findings?.some(x=>x.id===f.id)).length===1))))
}
// Scheduler recovery is restricted to an attached, active native Goal. A
// cleared Goal, manual pause, returned draft or halted team must stay stopped.
export function automaticTeam(team,captain){
 if(!team||team.halted||team.escalated||team.phase==='staged'||team.runtimeControl?.status!=='running'||
    !teamSession(captain?.session)||team.captainSessionId!==captain.id||team.tasks.some(t=>t.reassigning))return false
 const goal=events(captain.session).findLast(e=>e.type==='goal/change')?.data.goal
 return !!goal?.id&&goal.phase==='active'&&team.id===teamId(captain.session)
}
// A restored DSH session keeps the Goal but intentionally drops its activation.
// Only an actual human continuation or an already armed Goal may revive work.
export function restartGoal(team,captain,userSeq){
 if(!automaticTeam(team,captain))return
 const s=captain.session,goal=captain.ctx?.get?.('goals')?.get(captain)
 const history=events(s),latest=history.findLast(e=>e.type==='goal/change')?.data.goal
 if(!goal||goal.id!==latest.id||goal.revision!==latest.revision||goal.phase!=='active'||
    goal.roundsStarted>=goal.maxGoalRounds)return
 if(goal.activation==='armed')return goal
 const user=history.findLast(e=>e.type==='user/message'&&e.data.source?.kind==='user')
 if(userSeq==null||user?.seq!==userSeq||planApproval(s)!=='automatic')return
 const content=user.data.content
 const text=(Array.isArray(content)?content.filter(b=>b.type==='text').map(b=>b.text).join(' '):String(content||'')).trim()
 if(/暂停|停止|别继续|不要继续|不用继续|取消|先不|不再|别再|[?？]|\b(?:stop|pause|cancel|don't|not)\b/i.test(text))return
 if(/^(?:请|帮我|那就|可以了[,， ]*|直接)?(?:继续|接着|恢复执行|恢复任务|接上次)|^(?:please )?(?:resume|continue|carry on|go ahead)\b/i.test(text))return goal
}
export function retryIdle(team,captain,member,owned){
 if(!owned?.attemptId||owned.attempt!==1||!['claimed','in_progress'].includes(owned.status)||
    !automaticTeam(team,captain))return false
 const end=events(member.session).findLast(e=>e.type==='turn/start'||e.type==='turn/end')
 return end?.type==='turn/end'&&end.data?.reason?.kind==='completed'
}

export function closeTeam(s){
 const team=teamState(s)
 if(!team?.tasks?.length||team.phase==='staged')return 'No running team with evidence for this Goal revision.'
 const edit=events(s).findLast(e=>e.type==='goal/change'&&['edit','create','clear'].includes(e.data?.operation))
 if(edit?.data.operation==='edit'&&(!edit.time||!team.tasks.some(t=>evidenced(t)&&t.createdAt>=edit.time)))
  return 'Add and finish a task for the revised Goal before acceptance. Old evidence alone cannot close it.'
 if(team.members.some(m=>m.status==='working'))return 'Wait for active workers to settle.'
 if(team.halted)return 'Team halted. Await an explicit resume.'
 if(team.tasks.some(t=>t.kind==='review'&&t.status==='completed'&&t.verdict!=='pass'))return 'Independent review has no passing verdict.'
 if(team.tasks.some(t=>t.status!=='failed'&&!evidenced(t)))return 'Resolve open tasks and supply evidence before acceptance.'
 const failures=team.tasks.filter(t=>t.status==='failed')
 if(failures.length){
  const repairs=verifiedRepairs(team.tasks)
  const missing=failures.filter(t=>!covered(t,team.tasks,repairs))
  if(missing.length)return 'Resolve failed tasks '+missing.map(t=>t.id).join(', ')+'. Link repairs to all source findings or the failed task, then assign independent verification that depends on the repairs and records commands and acceptance results.'
 }
}
export const teamRevision=s=>hash(teamState(s)?.tasks||[])

// Display cache only. Never read this to authorize work or to close a Goal.
// A recreated board can share the old team id, so bind the creation time too.
// Side data is display-only. Never use panel records to authorize delivery.
function methodPath(team,member,task,home){
 const key=hash([team.captainSessionId,team.id,team.createdAt,member.id,member.name,task.id,task.attemptId])
 return join(home,'autopilot-reviews','methods',key+'.json')
}
export function publishMethods(team,member,task,data,home){
 if(!home||!team?.createdAt||!task?.attemptId||!member?.id)return
 const file=methodPath(team,member,task,home)
 mkdirSync(dirname(file),{recursive:true,mode:0o700})
 const temp=file+'.'+process.pid+'.tmp'
 writeFileSync(temp,JSON.stringify(data),{mode:0o600})
 renameSync(temp,file)
}
export function panelMethods(team,member,home=process.env.DSH_HOME||join(process.env.USERPROFILE||process.env.HOME||homedir(),'.dsh')){
 if(!member.id||!/^wish-[a-f0-9]{24}$/.test(team.id))return
 const tasks=team.tasks.filter(t=>t.assignee===member.name)
 const t=tasks.find(t=>['claimed','in_progress'].includes(t.status))||
  tasks.filter(t=>t.attemptId).sort((a,b)=>b.updatedAt-a.updatedAt)[0]
 if(!t?.attemptId)return
 try{
  const {labels,state,unresolved,checks,passed,edits}=JSON.parse(readFileSync(methodPath(team,member,t,home),'utf8'))
  return {task:t.id,labels,state,unresolved,checks,passed,edits,status:t.status,verdict:t.verdict}
 }catch{return undefined}
}
function panelPath(team,home){
 return join(home,'autopilot-reviews','teams',hash([team.captainSessionId,team.id,team.createdAt])+'.json')
}
export function publishReview(team,info,home){
 if(!team?.createdAt||!team.captainSessionId||!info?.wishRevision)return
 const file=panelPath(team,home)
 const data={status:info.reviewStatus,thread:info.codexThreadId,model:info.model,effort:info.effort,
  surface:info.acceptanceSurface,commands:info.commands?.length,revision:info.wishRevision,time:Date.now()}
 mkdirSync(dirname(file),{recursive:true,mode:0o700})
 const temp=file+'.'+process.pid+'.tmp'
 writeFileSync(temp,JSON.stringify(data),{mode:0o600})
 renameSync(temp,file)
}
export function panelReview(team,home=process.env.DSH_HOME||join(process.env.USERPROFILE||process.env.HOME||homedir(),'.dsh')){
 if(!team?.createdAt||!/^wish-[a-f0-9]{24}$/.test(team.id))return
 try{
  const data=JSON.parse(readFileSync(panelPath(team,home),'utf8'))
  if(!['running','no-findings','findings','incomplete','unavailable'].includes(data.status))return
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.thread))delete data.thread
  if(data.status==='running'&&Date.now()-data.time>16*60*1000)data.status='incomplete'
  if(data.revision!==hash(team.tasks||[]))data.status='previous'
  return data
 }catch{return undefined}
}
export const coordination=['agent_teams_claim_task','agent_teams_update_task','agent_teams_status','agent_teams_send_message']
export const captainTools=new Set(['agent_teams_create','agent_teams_add_member','agent_teams_remove_member','agent_teams_edit_plan','agent_teams_status','agent_teams_send_message','agent_teams_approve','agent_teams_reassign_task','agent_teams_create_task','agent_teams_resume','agent_teams_delete','update_goal','create_goal','get_goal','consult_task'])
const readers=['read','read_image','grep','glob','ops_glob','ops_grep','ops_inspect_local_file']
const rea=['inspect_model_artifact','inspect_android_package','inspect_apk_signature','inspect_managed_artifact','inspect_binary_layout'].map(k=>'mcp__rea__'+k)
export function memberTools(r){
 return new Set([...coordination,...readers.filter(n=>n!=='read_image'||r==='build'||specialty(r)),
  ...workspaceRole(r)?['write','edit','wish_exec']:[],...r==='rea'?rea:[],...assetRole(r)?['wish_asset']:[],
  ...r==='scout'?['github_search','github_inspect']:[],
  ...workspaceRole(r)||r==='rescue'?['wish_test','bash']:[]])
}
function grantedRoot(cwd,team,m,task){
 const member=team.members.find(w=>w.name===m.name&&w.status!=='removed')
 if(!member||!workspaceRole(m.role))throw Error('Missing workspace role')
 if(task.kind==='review'&&m.role!=='verify')throw Error('Only verify can write review evidence')
 if(!writer(m.role)&&member.writeRoot===undefined)return checkedPath(cwd,memberOutput(member,m))
 return scopes(cwd,team.members).get(m.name)
}
// Do not turn a file grant or a task with exclusions into a directory grant.
export function commandRoot(s,attempt){
 const m=teamMember(s),team=teamState(s,m),cwd=s.header.cwd
 const active=team?.tasks.filter(t=>t.assignee===m?.name&&['claimed','in_progress'].includes(t.status))
 const task=active?.[0]
 if(!attempt||active?.length!==1||task.reassigning||task.attemptId!==attempt||team.halted||team.runtimeControl&&team.runtimeControl.status!=='running')
  throw Error('No exclusive active assignment')
 const root=grantedRoot(cwd,team,m,task)
 if(!root||task.outOfScope?.length)throw Error('Use scoped file edits for this task scope with exclusions.')
 if(contains(workArea,root)||!task.inScope?.length)return root
 const [path]=task.inScope
 if(task.inScope.length!==1||!['.','./'].includes(path)&&!path.endsWith('/'))
  throw Error('wish_exec needs a single directory scope ending in /. Use file edits for narrow scopes.')
 const target=['.','./'].includes(path)?'.':checkedPath(cwd,path)
 if(!within(root,target))throw Error('Directory exceeds write scope')
 return target
}
export function memberAccess(s,name,args={},tests,callId){
 const m=teamMember(s)
 if(!m||!memberTools(m.role).has(name)||args.sandbox_permissions&&args.sandbox_permissions!=='use_default')return false
 if(coordination.includes(name))return true // upstream checks membership and attempt_id
 const t=teamState(s,m)
 const worker=t?.members.find(w=>w.id===s.id&&w.name===m.name)
 if(!worker||worker.stopping||worker.status==='removed'||worker.model!==routes[m.role]||worker.provider!=='litellm'||!t.tasks.some(x=>x.assignee===m.name&&['claimed','in_progress'].includes(x.status)))return false
 try{
  const cwd=s.header.cwd
  if(readers.includes(name))return canRead(cwd,null,name,args)
  if(name==='write'||name==='edit'){
   const active=t.tasks.filter(x=>x.assignee===m.name&&['claimed','in_progress'].includes(x.status))
   const task=active[0]
   if(active.length!==1||task.reassigning||t.halted||t.runtimeControl&&t.runtimeControl.status!=='running')return false
   const root=grantedRoot(cwd,t,m,task)
   if(!root||!canEdit(cwd,root==='.'?'':root,args))return false
   const path=checkedPath(cwd,args.file_path)
   if(root==='.'&&contains(workArea,path))return false
   // Review inScope identifies the source under examination, not a write grant.
   return taskPermits(cwd,contains(workArea,root)?{outOfScope:task.outOfScope}:task,path)
  }
  if(rea.includes(name))return isAbsolute(args.path)&&Object.keys(args).every(k=>['path','detail'].includes(k))&&(!args.detail||args.detail==='summary')&&!!checkedPath(cwd,args.path)&&statSync(args.path).isFile()
  if(name==='bash'){
   const test=tests?.get(callId)
   return test?.childId===s.id&&t.tasks.some(x=>x.assignee===m.name&&x.attemptId===test.attempt&&['claimed','in_progress'].includes(x.status))&&test.command===args.command&&args.timeoutMs===90000&&Object.keys(args).every(k=>['command','description','timeoutMs'].includes(k))
  }
  return true
 }catch{return false}
}

export function completionProblem(session,args,proof){
 if(args.status!=='completed')return
 const member=teamMember(session)
 const task=teamState(session,member)?.tasks.find(t=>t.id===args.task_id&&t.attemptId===args.attempt_id&&t.assignee===member.name)
 if(!task||!task.attemptId)return 'No matching active task attempt.'
 if(task.kind==='review'&&task.round>1&&(!args.commandsRun?.some(c=>c.status==='passed'&&c.exitCode===0&&c.command?.trim())||
    !args.acceptanceResults?.length||!args.acceptanceResults.every(a=>a.status==='passed'&&a.evidence?.trim())))
  return 'Include the actual passing commandsRun with exitCode 0 and passed acceptanceResults with evidence for the repaired findings.'
 if(!args.output?.trim()||/^\s*BLOCKED\b/i.test(args.output))return 'Supply evidence or mark the task failed.'
 const result=proof.get(session)
 const current=result?.attempt===task.attemptId?result:undefined
 if(current?.unresolved?.size&&member.role!=='investigate'){
  if(current.timeouts?.size)return 'Exit 124: timed-out checks remain unresolved. Stop retrying completed. Submit your findings once with status="failed" and notify the captain to split only the timed-out checks. Other passing commands do not clear them.'
  return 'Resolve each failing wish_test with a successful rerun, or submit the evidence with status="failed" and notify the captain. Do not resend the same completion.'
 }
 const missing=member.role==='investigate'?!current?.observed:
  (member.role==='verify'||!!current)&&current?.state!=='ready'
 if(missing)return 'Run wish_test once on actual files or behavior under /project with relative paths. No Git probes. Resolve failed checks or report failure. Keep output short and link the saved report.'
}
