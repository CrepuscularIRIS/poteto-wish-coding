// Policy only. AgentTeams owns task state, dependencies, attempts, delivery and recovery.
import {createHash} from 'node:crypto'
import {readFileSync,statSync,lstatSync} from 'node:fs'
import {join,isAbsolute,dirname} from 'node:path'
import {canRead,canEdit,checkedPath,contains,projectRoot} from './wish-scope.js'

const routes={build:'glm-5.4[1m]',rea:'glm-5.4[1m]',develop:'deepseek-v4.1-flash',scout:'deepseek-v4.1-flash',verify:'deepseek-v4.1-flash',investigate:'deepseek-v4.1-flash',recover:'deepseek-v4.1-flash',visual:'MiniMax-M4',model:'MiniMax-M4'}
const writer=r=>r==='build'||r==='develop'
const specialty=r=>r==='visual'||r==='model'
const role=name=>name?.replace(/[0-9]+$/,'')
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,24)
const events=s=>s?.snapshotEvents?.()||[]
export function teamId(session){
 const goal=events(session).findLast(e=>e.type==='goal/change')?.data.goal
 return 'wish-'+hash([session.id,goal?.id,goal?.revision])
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
 if(value==='.')return '.'
 const invalid=()=>Error('Set writeRoot to one relative path, e.g. "citadel/". Keep the description in role.')
 if(typeof value!=='string'||!value.trim()||value!==value.trim()||isAbsolute(value)||
    /[，；。：,;:\n\r]/u.test(value)||legacy&&(!/^[\w.@+/-]+$/.test(value)||/^(writer|engineer|developer|implementer|build|develop|worker)$/i.test(value)))throw invalid()
 try{return checkedPath(cwd,value)}catch{throw invalid()}
}
function within(root,path){return root==='.'||contains(root,path)}
function assignment(cwd,members,task){
 const m=members.find(x=>x.name===task.assignee&&x.status!=='removed')
 if(!m||!writer(role(m.name))){
  if(['implementation','repair'].includes(task.kind))throw Error('Assign implementation and repair to build or develop. Use recover for read-only diagnosis.')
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
 let assets=0,writers=0
 for(const m of members){
  const r=role(m.name)
  if(!Object.hasOwn(routes,r)||!/^([a-z]+)\d*$/.test(m.name))throw Error('Use Wish member names, e.g. build1, develop1, verify')
  if(specialty(r)&&++assets>1)throw Error('Use only one M4 specialist')
  if(!writer(r)){
   if(m.writeRoot!==undefined)throw Error('This role is read-only for project files')
   continue
  }
  writers++
  let root
  try{root=writeRoot(cwd,m)}catch(err){
   // Old, already-spawned members may have only a prose role. They have
   // no grant, but must not block unrelated writers or team recovery.
   if(m.id&&!Object.hasOwn(m,'writeRoot'))continue
   throw err
  }
  if([...roots.values()].some(path=>within(path,root)||within(root,path)))throw Error('Assign disjoint writer paths via writeRoot')
  roots.set(m.name,root)
 }
 if(writers>4||members.length-writers>3)throw Error('Limit the roster to four writers and three other members')
 return roots
}
function routedMember(cwd,m){
 const {name}=m
 const r=role(name)
 if(!Object.hasOwn(routes,r))throw Error('Use a Wish member name such as build, develop2 or verify')
 if(!writer(r)&&m.writeRoot!==undefined)throw Error('This role is read-only for project files')
 return {name,role:m.role?.trim()||r,...writer(r)&&{writeRoot:writeRoot(cwd,m)},provider:'litellm',model:routes[r],...(!specialty(r)&&{reasoning_effort:'high'})}
}
// Check the resulting roster under AgentTeams' own write lock, including UI mutations.
export function validateTeam(root,team){
 if(!/^wish-[0-9a-f]{24}$/.test(team.id))throw Error('Invalid Wish team id')
 const cwd=dirname(root)
 safeRoot(cwd,team.id)
 scopes(cwd,team.members)
 for(const task of team.tasks||[]){
  if(['pending','claimed','in_progress'].includes(task.status)&&!task.reassigning)assignment(cwd,team.members,task)
 }
 for(const m of team.members){
  if(m.status==='removed')continue
  if(m.provider!=='litellm'||m.model!==routes[role(m.name)]||m.toolPolicy||m.executionPrompt)
   throw Error('Member name determines model, tools and instructions')
 }
}
export function teamArguments(s,tool,args){
 if(tool==='agent_teams_create')return teamPlan(s,args)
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
     if(!writer(role(op.member_name)))throw Error('This role is read-only for project files')
     return {...op,writeRoot:writeRoot(s.header.cwd,op)}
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
  if(task&&team)assignment(s.header.cwd,team.members,{...task,assignee})
 }
 if(tool==='agent_teams_remove_member'){
  const t=teamState(s)
  if(!t||t.tasks.some(x=>x.assignee===args.name?.trim()&&['pending','claimed','in_progress'].includes(x.status)))throw Error('Reassign unfinished work before removing a member')
 }
 return args
}
export function teamPlan(s,args){
 const plan=args.plan,name=teamId(s)
 safeRoot(s.header.cwd,name)
 if(!teamSession(s)||!plan?.tasks?.length||!plan.members?.length||args.profile)throw Error('Use one inline AgentTeams plan in Wish Teams')
 const members=plan.members.map(m=>routedMember(s.header.cwd,m))
 scopes(s.header.cwd,members)
 if(plan.tasks.some(t=>!members.some(m=>m.name===t.assignee)))throw Error('Assign each task to one named member')
 return {...args,name,approval:args.approval??'required',plan:{...plan,members}}
}
export function teamState(s,member){
 try{
  const id=member?.id||teamId(s)
  const data=JSON.parse(readFileSync(safeRoot(s.header.cwd,id),'utf8'))
  if(data.id===id&&data.captainSessionId===(member?s.header.parentSession:s.id))return data
 }catch{}
}
export function closeTeam(s){
 const team=teamState(s)
 if(!team?.tasks?.length||team.phase==='staged')return 'No running team with evidence for this Goal revision.'
 if(team.members.some(m=>m.status==='working'))return 'Wait for active workers to settle.'
 if(team.tasks.some(t=>t.status!=='completed'||!t.output?.trim()||/^\s*BLOCKED\b/i.test(t.output)))return 'Resolve open tasks and supply evidence before acceptance.'
}
export const teamRevision=s=>hash(teamState(s)?.tasks||[])
export const coordination=['agent_teams_claim_task','agent_teams_update_task','agent_teams_status','agent_teams_send_message']
export const captainTools=new Set(['agent_teams_create','agent_teams_add_member','agent_teams_remove_member','agent_teams_edit_plan','agent_teams_status','agent_teams_send_message','agent_teams_approve','agent_teams_reassign_task','agent_teams_create_task','agent_teams_resume','agent_teams_delete','update_goal','create_goal','get_goal','consult_task','ask_user_question'])
const readers=['read','read_image','grep','glob','ops_glob','ops_grep','ops_inspect_local_file']
const rea=['inspect_model_artifact','inspect_android_package','inspect_apk_signature','inspect_managed_artifact','inspect_binary_layout'].map(k=>'mcp__rea__'+k)
export function memberTools(r){
 return new Set([...coordination,...readers.filter(n=>n!=='read_image'||r==='build'||specialty(r)),
  ...writer(r)?['write','edit']:[],...r==='rea'?rea:[],...specialty(r)?['wish_asset']:[],
  ...r==='scout'?['github_search','github_inspect']:[],
  ...writer(r)||r==='investigate'||r==='verify'?['wish_test','bash']:[]])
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
   const root=scopes(cwd,t.members).get(m.name)
   if(!root||!canEdit(cwd,root==='.'?'':root,args))return false
   const active=t.tasks.filter(x=>x.assignee===m.name&&!x.reassigning&&['claimed','in_progress'].includes(x.status))
   return active.length===1&&taskPermits(cwd,active[0],checkedPath(cwd,args.file_path))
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
 if(!args.output?.trim()||/^\s*BLOCKED\b/i.test(args.output))return 'Supply evidence or mark the task failed.'
 const result=proof.get(session)
 const current=result?.attempt===task.attemptId?result:undefined
 if(current?.unresolved?.size&&member.role!=='investigate')return 'Re-run each failing wish_test successfully before completion.'
 const missing=member.role==='investigate'?!current?.observed:
  (member.role==='verify'||!!current)&&current?.state!=='ready'
 if(missing)return 'Run wish_test for this attempt and resolve failed checks, or report failure.'
}
