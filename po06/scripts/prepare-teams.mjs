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
 writeFileSync(path,"import {teamSession,teamMember,teamArguments,validateTeam} from './wish-teams.js';\n"+src.replace(from,to))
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
patch('capabilities','return agent !== undefined && states.get(agent)?.member ? TEAM_MEMBER_PROMPT : captainPrompt;',`
            if (teamMember(agent?.session)) return TEAM_MEMBER_PROMPT;
            return teamSession(agent?.session) ? captainPrompt : '';`)
// Wish captains deliberately have no filesystem preset. Give workers Standard,
// with the role restrictions applied by Wish before their first model request.
patch('harness-compat','...request, signal: spec.signal, delivery:',"...request, agentPreset: 'standard', maxDepth: 1, signal: spec.signal, delivery:")
// A peer can be inside a slow tool when its colleague finishes. Preserve only
// same-attempt peer facts. Failed/reassigned work and captain mail stay unchanged.
patch('mailbox','message.sourceTaskStatus === task.status)',"message.sourceTaskStatus === task.status || (message.to !== CAPTAIN_KEY && task.status === 'completed' && message.sourceTaskStatus === 'in_progress'))")
