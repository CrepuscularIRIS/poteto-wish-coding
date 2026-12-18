// Apply only to a fresh npm pack extraction of NanmiCoder/dsh-agent-teams 1a75e07.
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
const dir=process.argv[2]
const pkg=JSON.parse(readFileSync(join(dir,'package.json')))
if(pkg.name!=='@nanmicoder/dsh-agent-teams'||pkg.version!=='0.1.34')throw Error('Expected AgentTeams 0.1.34')
function patch(file,from,to){
 const path=join(dir,'lib',file+'.js')
 const src=readFileSync(path,'utf8')
 if(src.split(from).length!==2)throw Error('Unexpected source '+file)
 const imports=['tools','state','capabilities'].includes(file)?"import {teamSession,teamMember,teamArguments,validateTeam} from './wish-teams.js';\n":''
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
const rootField="writeRoot: { type: 'string', description: 'For build/develop only. One project-relative path, e.g. citadel/. Never include prose. Disjoint from other writers.' }"
const roleField="role: { type: 'string', description: 'Optional human-readable responsibility. Does not grant access.' }"
for(const [file,from,to] of [
 ['tools',"name: { type: 'string', required: true }, role: { type: 'string' },",
          "name: { type: 'string', required: true }, "+roleField+", "+rootField+","],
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
// Wish captains deliberately have no filesystem preset. Give workers Standard,
// with the role restrictions applied by Wish before their first model request.
patch('harness-compat','...request, signal: spec.signal, delivery:',"...request, agentPreset: 'standard', maxDepth: 1, signal: spec.signal, delivery:")
// A peer can be inside a slow tool when its colleague finishes. Preserve only
// same-attempt peer facts. Failed/reassigned work and captain mail stay unchanged.
patch('mailbox','message.sourceTaskStatus === task.status)',"message.sourceTaskStatus === task.status || (message.to !== CAPTAIN_KEY && task.status === 'completed' && message.sourceTaskStatus === 'in_progress'))")
