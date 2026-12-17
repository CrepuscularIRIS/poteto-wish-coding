// Policy only. AgentTeams owns task state, dependencies, attempts, delivery and recovery.
import {createHash} from 'node:crypto'
import {readFileSync,statSync,lstatSync} from 'node:fs'
import {join,isAbsolute} from 'node:path'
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
 return (events(s).findLast(e=>e.type==='agent-preset/selected')?.data.agentPreset||s.header?.agentPreset)==='wish-teams'
}
function safeRoot(cwd,id){
 const base=projectRoot(cwd)
 for(const path of [join(base,'.agent-teams'),join(base,'.agent-teams',id),join(base,'.agent-teams',id,'team.json')]){
  if(lstatSync(path,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Unsafe AgentTeams state path')
 }
 return join(base,'.agent-teams',id,'team.json')
}
function scopes(cwd,members){
 const roots=new Map()
 let assets=0
 for(const m of members){
  const r=role(m.name)
  if(!Object.hasOwn(routes,r)||!/^([a-z]+)\d*$/.test(m.name))throw Error('Use Wish member names, e.g. build1, develop1, verify')
  if(specialty(r)&&++assets>1)throw Error('Use only one M4 specialist')
  if(!writer(r))continue
  const root=m.role==='.'?'':checkedPath(cwd,m.role)
  if([...roots.values()].some(path=>!root||!path||contains(path,root)||contains(root,path)))throw Error('Assign disjoint writer paths via member.role')
  roots.set(m.name,root)
 }
 if(roots.size>4||members.length-roots.size>3)throw Error('Limit the roster to four writers and three other members')
 return roots
}
export function teamPlan(s,args){
 const plan=args.plan,name=teamId(s)
 safeRoot(s.header.cwd,name)
 if(!teamSession(s)||!plan?.tasks?.length||!plan.members?.length||args.profile)throw Error('Use one inline AgentTeams plan in Wish Teams')
 scopes(s.header.cwd,plan.members)
 const members=plan.members.map(({name,role:scope})=>{
  const r=role(name)
  return {name,role:writer(r)?scope:r,provider:'litellm',model:routes[r],...(!specialty(r)&&{reasoning_effort:'high'})}
 })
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
export const captainTools=new Set(['agent_teams_create','agent_teams_status','agent_teams_send_message','agent_teams_approve','agent_teams_reassign_task','agent_teams_create_task','agent_teams_resume','agent_teams_delete','update_goal','create_goal','get_goal','consult_task','ask_user_question'])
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
  if(name==='write'||name==='edit')return canEdit(cwd,scopes(cwd,t.members).get(m.name),args)
  if(rea.includes(name))return isAbsolute(args.path)&&Object.keys(args).every(k=>['path','detail'].includes(k))&&(!args.detail||args.detail==='summary')&&!!checkedPath(cwd,args.path)&&statSync(args.path).isFile()
  if(name==='bash'){
   const test=tests?.get(callId)
   return test?.childId===s.id&&test.command===args.command&&args.timeoutMs===90000&&Object.keys(args).every(k=>['command','description','timeoutMs'].includes(k))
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
 const missing=member.role==='investigate'?!current?.observed:
  (member.role==='verify'||!!current)&&current?.state!=='ready'
 if(missing)return 'Run wish_test for this attempt and resolve failed checks, or report failure.'
}
