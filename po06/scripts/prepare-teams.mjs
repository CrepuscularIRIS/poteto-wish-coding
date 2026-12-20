// Apply only to a fresh npm pack extraction of NanmiCoder/dsh-agent-teams 1a75e07.
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {memberNaming,teamLimit} from '../lib/wish-teams.js'
const dir=process.argv[2]
const pkg=JSON.parse(readFileSync(join(dir,'package.json')))
if(pkg.name!=='@nanmicoder/dsh-agent-teams'||pkg.version!=='0.1.34')throw Error('Expected AgentTeams 0.1.34')
function patch(file,from,to){
 const path=join(dir,'lib',file+'.js')
 const src=readFileSync(path,'utf8')
 if(src.split(from).length!==2)throw Error('Unexpected source '+file)
 const imports=['tools','state','capabilities'].includes(file)?"import {teamSession,teamMember,teamArguments,validateTeam,scheduleReview,captainCanWait,reviewSlot,restartGoal,retryIdle} from './wish-teams.js';\n":''
 writeFileSync(path,(src.startsWith(imports)?'':imports)+src.replace(from,to))
}
for(const file of ['wish-scope.js','wish-teams.js'])copyFileSync(new URL('../lib/'+file,import.meta.url),join(dir,'lib',file))
patch('state','export async function writeTeam(stateRoot, state, commit) {',`export async function writeTeam(stateRoot, state, commit) {
    validateTeam(stateRoot, state);`)
patch('tools',"ctx.tools.register(Object.assign(definition, { environment: 'independent', host: 'independent' }));",`
        const execute = definition.execute;
        const available = ({agent}) => teamSession(agent?.session) || !!teamMember(agent?.session);
        ctx.tools.register({...definition, environment: 'independent', host: 'independent',
            execute(args, exec) {
                if (!available(exec)) throw Error('Wish Teams required');
                return execute.call(definition, teamArguments(exec.agent.session,definition.name,args), exec);
            }
        }, {when:available});`)
// Keep the grant separate through profile normalization, staged editing and
// live expansion. Upstream role remains the member's human-readable brief.
const memberField="name: { type: 'string', required: true, description: "+JSON.stringify(memberNaming)+" }"
const rootField="writeRoot: { type: 'string', description: 'Required for build/develop/relief. Optional independent output for planner/scout/recover/investigate/verify. One project-relative path, e.g. citadel/. Never include prose. Disjoint from other writers.' }"
const roleField="role: { type: 'string', description: 'Optional human-readable responsibility. Does not grant access.' }"
for(const [file,from,to] of [
 ['tools',"name: { type: 'string', required: true, description: 'Unique member name inside the team.' }",memberField],
 ['tools',"members: { type: 'array', required: true, items:", "members: { type: 'array', required: true, description: 'At most "+teamLimit+" workers including reviewers. Use distinct names for parallel tasks.', items:"],
 ['tools',"name: { type: 'string', required: true }, role: { type: 'string' },",
          memberField+", "+roleField+", "+rootField+","],
 ['tools',"role: { type: 'string', description: 'Role of the member (e.g. researcher, engineer, reviewer).' },",roleField+", "+rootField+","],
 ['tools',"role: { type: 'string', description: 'Optional member role.' },",roleField+", "+rootField+","],
 ['snapshot',"role: member.role ?? '',","role: member.role ?? '', ...member.writeRoot && { writeRoot: member.writeRoot },"],
 ['client','children: role || t("plan.member.roleFallback")','children: member.writeRoot ? "writeRoot = "+member.writeRoot+" · "+role : role || t("plan.member.roleFallback")'],
 ['profiles',"const MEMBER_KEYS = ['name', 'role',","const MEMBER_KEYS = ['name', 'role', 'writeRoot',"],
 ['profiles',"omitUndefined({ name, role, provider, model, reasoningEffort,","omitUndefined({ name, role, writeRoot: raw.writeRoot, provider, model, reasoningEffort,"],
 ['tools','role: template.role,','role: template.role, ...template.writeRoot !== undefined && { writeRoot: template.writeRoot },'],
 ['tools','role: args.role,','role: args.role, ...args.writeRoot !== undefined && { writeRoot: args.writeRoot },'],
 ['tools','role: operation.role ?? member.role,','role: operation.role ?? member.role, writeRoot: operation.writeRoot,'],
 ['tools','member.role = trimmedOptional(mutation.role);',
  'if (mutation.writeRoot !== undefined) member.writeRoot = mutation.writeRoot;\n                    member.role = trimmedOptional(mutation.role);'],
 ['tools','${member.name} [${member.role}]','${member.name} [${member.role}]${member.writeRoot ? " writeRoot="+member.writeRoot : ""}'],
])patch(file,from,to)
// The preset already opts in. Keep the scheduler's approval, attempt and
// recovery rules, omit its generic opt-in, model inheritance and auto-archive.
patch('capabilities','${TEAM_ACTIVATION_PROMPT}\\n\\n${config.captainPrompt()}', '${config.captainPrompt()}')
patch('index','captainPrompt: () => usageSectionText(TEAM_TOOL_NAMES.join(\', \'), formatProfilesForPrompt(config.profiles)),',
 `captainPrompt: () => usageSectionText(TEAM_TOOL_NAMES.join(', ')).split('\\n').filter(line =>
    !line.startsWith('2. Add each needed role once;') && !line.startsWith('10. Wait for all required tasks')).join('\\n'),`)
patch('index','and approval="required"; automatic approval requires an explicit request to run immediately.', 'and approval="automatic" for authorized work. Stage only if the user explicitly requests plan review.')
patch('index','Build the complete smallest useful DAG while staged.', 'Build the smallest useful DAG in the initial plan.')
patch('index','Present the plan and end your turn for review; never approve in that planning turn.', 'Only for staged plans, present the plan and wait for review.')
patch('tools','Use approval=required for a two-phase plan:', 'Use approval=automatic for authorized tasks. Only when the user asks to review first, use approval=required:')
patch('tools','approval=automatic preserves the legacy immediate-execution path.', 'Do not ask again after panel approval.')
patch('quality-gates','Escalate to the user instead of inventing another needs_revision cycle.', 'Captain should resolve remaining in-scope findings with targeted repairs and independent verification. Ask only if the scope or authority changes.')
patch('capabilities','return agent !== undefined && states.get(agent)?.member ? TEAM_MEMBER_PROMPT : captainPrompt;',`
            if (teamMember(agent?.session)) return TEAM_MEMBER_PROMPT;
            return teamSession(agent?.session) ? captainPrompt : '';`)
// Keep the captain's PTC transport out of worker sessions. Use scoped Minimal,
// with the role restrictions applied by Wish before their first model request.
patch('harness-compat','...request, signal: spec.signal, delivery:',"...request, agentPreset: 'wish-worker-minimal', maxDepth: 1, signal: spec.signal, delivery:")
// A peer can be inside a slow tool when its colleague finishes. Preserve only
// same-attempt peer facts. Failed/reassigned work and captain mail stay unchanged.
patch('mailbox','message.sourceTaskStatus === task.status)',"message.sourceTaskStatus === task.status || (message.to !== CAPTAIN_KEY && task.status === 'completed' && message.sourceTaskStatus === 'in_progress'))")

// Show external acceptance next to the native task counts, including cold sessions.
patch('snapshot',"import { readdir } from 'node:fs/promises';",
 "import { readdir } from 'node:fs/promises';\nimport {panelReview,panelMethods} from './wish-teams.js';")
patch('snapshot','teamId: state.id,','teamId: state.id, wishReview: panelReview(state),')
patch('snapshot','id: member.id,\n            name: member.name,','id: member.id, wishMethods: panelMethods(state,member),\n            name: member.name,')
function WishReviewStrip(team){
 if(!/^wish-[a-f0-9]{24}$/.test(team.teamId))return null
 const h=react_jsx_runtime.jsx
 const review=team.wishReview
 const labels={running:'验收中',findings:'需修复',incomplete:'证据不足',unavailable:'验收中断',previous:'上次验收 · 任务已更新','no-findings':'验收通过'}
 const members=team.members.filter(m=>m.id&&m.status!=='removed')
 if(!review&&!members.length)return null
 const rows=members.map(m=>{
  const r=m.wishMethods
  const stale=team.tasks?.find(t=>t.id===r?.task)?.verdictStale
  const gap=stale?'复核已过期':r?.unresolved?r.unresolved+' 项检查未通过':r?.state==='pending'?'待重新检查':
   r?.status==='failed'||r?.verdict&&r.verdict!=='pass'?'任务未通过':''
  const evidence=[r?.edits&&'文件写入 '+r.edits+' 次',r?.checks?'检查 '+r.passed+'/'+r.checks+' 次通过':'暂无检查记录',
   r?.state==='ready'&&!r.unresolved&&r.passed<r.checks&&'复测通过'].filter(Boolean).join(' · ')
  const methods=r?.labels?.length?'已注入 · '+r.labels.join('、'):'暂无方法注入记录'
  return {key:m.id,gap,content:[
   h('strong',{children:[m.name,r?.task].filter(Boolean).join(' · ')},'name'),
   h('div',{style:{opacity:.84},children:methods},'methods'),
   h('div',{style:{fontWeight:gap?600:400,opacity:gap?1:.84},children:[evidence,gap].filter(Boolean).join(' · ')},'checks')]}
 })
 const gaps=rows.filter(r=>r.gap).length
 const tone=review?.status==='no-findings'?'#3bb77a':['findings','unavailable','incomplete'].includes(review?.status)?'#e3a241':'#699cf2'
 const detail=[review?.model,review?.effort,review?.surface==='code'?'代码验收':review?.surface,
   review?.commands!=null?review.commands+' 条成功命令':''].filter(Boolean).join(' · ')
 return h('div',{'data-wish-review':review?.status||'none',style:{display:'flex',alignItems:'center',gap:'6px 12px',flexWrap:'wrap',
  padding:'8px 10px',borderRadius:8,background:'rgba(115,145,190,.09)',fontSize:12,lineHeight:1.5},
  children:[rows.length>0&&h('details',{'data-poteto-methods':'',style:{width:'100%',overflowWrap:'anywhere'},
    children:[h('summary',{style:{cursor:'pointer',fontWeight:600},children:'Poteto · 方法与核验 · '+rows.length+' 人'+(gaps?' · '+gaps+' 人待处理':'')},'title'),
     h('div',{style:{opacity:.7,marginTop:6},children:'显示每人的当前或最近任务。注入只表示规则送达。统计直接编辑和隔离检查，含重试。'},'hint'),
     ...rows.map(r=>h('div',{style:{borderTop:'1px solid rgba(130,145,165,.24)',marginTop:6,paddingTop:6},children:r.content},r.key))]},'methods'),
   review&&h('span',{style:{color:tone,fontWeight:600},children:'Codex Desktop · '+labels[review.status]},'verdict'),
   detail&&h('span',{style:{opacity:.8},children:detail},'model'),
   review?.thread&&h('a',{href:'codex://threads/'+review.thread,target:'_blank',rel:'noopener noreferrer',
    title:review.thread,style:{marginLeft:'auto',color:'#699cf2',textDecoration:'underline'},children:'打开验收会话 ↗'},'thread')]})
}
patch('client','const heroTone = discarded || stopped ?',WishReviewStrip.toString()+'\n const heroTone = discarded || stopped ?')
const kpi='(0, react_jsx_runtime.jsxs)("div", {\n'+'\t'.repeat(9)+'className: ActivityPanel_module_css_default.heroKpiGrid,'
patch('client',kpi,'!historic && WishReviewStrip(team),\n'+kpi)
const editor='team.phase === "staged" && !historic && !readOnly && modelDirectory !== void 0 && onContinuePlanning'
patch('client',editor,'!workspace && !historic && WishReviewStrip(team),\n'+editor)

// Add the first review in the same locked commit as the worker's completion.
// Keep upstream's own repair, re-review, attempt and artifact binding rules.
patch('tools','let followUpSummary;',`const review = scheduleReview(fresh, task);
                if (review) {
                    const gate = validateCreateTask({ ...fresh, tasks: fresh.tasks.filter(t => t !== review) }, review);
                    if (!gate.ok) throw Error(gate.error);
                }
                let followUpSummary;`)
patch('tools','for (const created of followUp?.created ?? []) {',
 'for (const created of review ? [review] : followUp?.created ?? []) {')
// A fully settled board can legitimately be extended after a restart. Keep
// stopped or interrupted boards paused until the user explicitly resumes.
patch('tools','fresh.tasks.push(task);\n                await writeTeam(stateRoot, fresh);',
 `if (fresh.runtimeControl?.status === 'running' && !fresh.halted && fresh.tasks.length &&
                    fresh.tasks.every(t => TERMINAL_TASK_STATUSES.includes(t.status))) {
                    fresh.runtimeControl.ownerId = PROCESS_RUNTIME_OWNER_ID;
                }
                const slot = reviewSlot(fresh, task, config.maxMembers);
                if (slot) {
                    await validateMemberLlmSelections(ctx, [slot], exec.signal);
                    fresh.members.push({ ...slot, id: '', status: 'idle', joinedAt: Date.now() });
                }
                if (kind === 'review' && fresh.tasks.some(t => t.kind === 'review' && t.reviewedTaskId === task.reviewedTaskId &&
                    ['pending', 'claimed', 'in_progress'].includes(t.status))) throw Error('A review is already scheduled for that task.');
                fresh.tasks.push(task);
                await writeTeam(stateRoot, fresh);`)
// Keep durable mail and native abnormal settlement. A successful intermediate
// report must not produce a separate captain inference on either channel.
patch('tools',"if (captain !== undefined && prepared.identity.kind === 'member') {",
 `if (captain !== undefined && prepared.identity.kind === 'member' &&
                    !(prepared.message.sourceTaskStatus === 'completed' && !isTeamPaused(prepared.fresh) && captainCanWait(prepared.fresh, captain))) {`)
patch('mailbox',"const PREFIX = ",`import {captainCanWait} from './wish-teams.js';
import {isTeamSuspended} from './state.js';
const PREFIX = `)
patch('mailbox',"if (latest?.status === 'completed' && reports.some",`if (latest?.status === 'completed' && !isTeamSuspended(team) && captainCanWait(team, payload.agent)) {
                                redundantSettlements.add(member.id);
                                continue;
                            }
                            if (latest?.status === 'completed' && reports.some`)
patch('members','when you complete a task or hit a blocker.', 'only for actionable blockers. After a successful update_task finish without a second report.')
patch('members','Then report once as described below and become idle.', 'On success become idle immediately.')
patch('index','Handle reports/user work, then yield when waiting is all that remains: reports wake you automatically.',
 'Yield while workers run. Routine progress stays on the board. On final settlement read the result and close the whole Goal once.')

// Tauri boots DSH with --input-type=module --eval. The file-backed audit
// worker needs no host eval flags or preloads. Never retry with an empty audit.
patch('workspace-audit-service',
 "new Worker(this.options.workerUrl ?? new URL('./workspace-audit-worker.js', import.meta.url))",
 "new Worker(this.options.workerUrl ?? new URL('./workspace-audit-worker.js', import.meta.url), {execArgv: []})")
patch('quality-gates','export function verdictAuditNotes(team, audit = {}) {',
 "import {splitVerificationReviews} from './wish-teams.js';\nexport function verdictAuditNotes(team, audit = {}) {")
patch('quality-gates','// A drifted gate without a sound covering verdict',
 `const branches = splitVerificationReviews(team, item, sound, found);
        if (branches) {
            notes.push({ taskId: item.id, level: 'warning', message: detail + ' — superseded jointly by ' + branches.join(', ') + ' on current bytes' });
            continue;
        }
        // A drifted gate without a sound covering verdict`)

// A rejected owner must fail before the first durable handoff write, including
// reassignments initiated from the panel, not only those from the captain.
for(const indent of [16,12]){
 const line=' '.repeat(indent)+'invalidateTaskAttempt(task, target, true);'
 patch('tools','\n'+line,'\n'+' '.repeat(indent)+'validateTeam(stateRoot, { ...fresh, tasks: [{ ...task, assignee: target, status: "pending" }] });\n'+line)
}
// Only the attached captain of a running Wish Goal can recover after a host
// restart. Native resume preserves mailboxes, member histories and attempts.
patch('tools','const switchModels = ({ workspace, teamId, captain, expectedRevision, captainModel, members, signal }) =>',
 `const restoreWish = async (captain,userSeq) => {
        if (!teamSession(captain?.session)) return;
        const workspace = workspaceOf(captain);
        const team = await findTeamByCaptain(stateRootOf(workspace, config), captain.id);
        if (!team || !effectiveRuntimeControl(team).ownerRestarted) return;
        const goal=restartGoal(team,captain,userSeq);
        if(!goal)return;
        const result=await resumeTeam({workspace,teamId:team.id,captain,expectedRevision:team.runtimeControl.revision,
            requestId:'wish-restart-'+PROCESS_RUNTIME_OWNER_ID+'-'+team.id,reason:'Continue the active Wish Goal after restart'});
        if(result.status!=='running' || goal.activation==='armed')return;
        const fresh=await readTeam(stateRootOf(workspace,config),team.id);
        const current=restartGoal(fresh,captain,userSeq);
        if(current?.activation==='disarmed' && goal.id===current.id && goal.revision===current.revision)
            captain.ctx.get('goals').resume(captain,{id:goal.id,revision:goal.revision});
    };
    const onRestore = (captain,seq) => void restoreWish(captain,seq).catch(error => ctx.logger.warn('Wish restart recovery: '+error.message));
    // Let native idle handling settle first. Clear just the exact parked
    // first attempt, then let the upstream scheduler own all dispatch.
    const recoverMember = async (agent,member,turn) => {
        const workspace=workspaceOf(agent), stateRoot=stateRootOf(workspace,config);
        const captain=ctx.agents.get(agent.session.header.parentSession);
        const retry=await withTeamLock(teamLockKey(stateRoot,member.id),async()=>{
            const team=await readTeam(stateRoot,member.id);
            const owner=team?.members.find(m=>m.id===agent.id && m.name===member.name);
            if(!owner || owner.stopping || owner.status!=='idle' || agent.status!=='idle')return false;
            const owned=team.tasks.find(t=>t.assignee===member.name && ['claimed','in_progress'].includes(t.status));
            if(!retryIdle(team,captain,agent,owned) ||
                agent.session.snapshotEvents().findLast(e=>e.type==='turn/end')?.seq!==turn)return false;
            scheduler.clearParkedAttempt(agent.id);
            return true;
        });
        if(retry)await scheduler.kickMember(workspace,member.id,member.name,captain);
    };
    ctx.on('agent/status', ({agent,status}) => {
        if(status==='running')onRestore(agent);
        const member=status==='idle' && teamMember(agent.session);
        if(member){
            const turn=agent.session.snapshotEvents().findLast(e=>e.type==='turn/end')?.seq;
            if(turn!=null)setTimeout(()=>void recoverMember(agent,member,turn).catch(error=>ctx.logger.warn('Wish continuation: '+error.message)),100);
        }
    });
    ctx.on('session/event', (session,event) => {
        if(event.type==='user/message' && event.data.source?.kind==='user' && teamSession(session))
            queueMicrotask(()=>onRestore(ctx.agents.get(session.id),event.seq));
        if(event.type==='goal/change' && event.data?.operation==='resume')queueMicrotask(()=>onRestore(ctx.agents.get(session.id)));
    });
    const switchModels = ({ workspace, teamId, captain, expectedRevision, captainModel, members, signal }) =>`)
patch('runtime-control','The user explicitly resumed team','Continuing team')
patch('index','Plan the entire DAG while staged,','Plan dependencies before execution,')
