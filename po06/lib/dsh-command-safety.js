// DSH tool boundary only. The upstream library permits ordinary rm and reboots.
// These additional conservative text checks are not an OS sandbox.
import {checkCommand} from 'cc-safety-net/api'
import {resolve} from 'node:path'

const shells=new Set(['bash','pwsh','shell','ops_bash','bash_persistent','pwsh_persistent','wish_exec','wish_test'])
const destructive=/(?:^|[\s/;|&(){}<>=`:,!])(?:rm|rmdir|unlink|shred|trash(?:-put)?|-delete|remove-item|reboot|poweroff|shutdown|halt|kexec|telinit|kill(?:all|all5)?|pkill|restart-computer|stop-computer|(?:stop|restart)-service|stop-process)(?=$|[\s;|&(){}<>`:,!])/i
const service=/(?:^|[\s/;|&()=`])(?:systemctl|service|loginctl|systemd-run|docker|podman|supervisorctl|pm2|npm|pnpm|yarn|kubectl|rc-service|init\.d\/\S+)\s+[^\n;&|]*?\b(?:[\w-]*restart|reexec|daemon-reexec|poweroff|soft-reboot|reboot|halt|stop|terminate-user|terminate-session|suspend|hibernate)\b|(?:^|[\s/;|&()=`])restart(?:[._-][\w.-]+)?(?:$|\s)|\binit\s+[06]\b/i
const inline=/\.(?:rm(?:Sync)?|rmdir(?:Sync)?|unlink(?:Sync)?|rmtree|remove|reboot|kill(?:pg)?)\s*\(/i
const deny=reason=>'DSH safety: '+reason+'. Do not retry via a wrapper, script, another tool or agent. Continue safe work.'

export function commandProblem(name,args,base){
 if(!shells.has(name))return
 const command=args.command
 if(args.script_path||typeof command!=='string'||!command.trim())return deny('An inspectable inline command is required')
 const flat=command.replace(/\\\r?\n/g,'').replace(/['"\\]/g,'').replace(/\$\{?IFS\}?/g,' ')
 if(destructive.test(flat)||service.test(flat)||inline.test(flat))return deny('Deletion, process termination and restarts are disabled')
 try{
  const cwd=resolve(base,args.workdir??args.cwd??args.working_directory??'.')
  const result=checkCommand({cwd,command})
  if(result.kind!=='allow')return deny('CC Safety Net blocked '+result.ruleId)
 }catch{return deny('Command analysis unavailable')}
}
