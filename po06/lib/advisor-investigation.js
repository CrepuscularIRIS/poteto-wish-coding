import {artifactHash} from './advisor-subjects.js'
// Independent reviewer/investigator tool: local source evidence, never a shell.
import { spawnSync, execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { resolveInsideRoot, executeReadOnlyTool, toolRead } from './read-tools.js'
import { realpathSync, existsSync, readFileSync, statSync } from 'node:fs'
import { relative, isAbsolute, normalize, join } from 'node:path'

export const INSPECT_TOOL = 'review_inspect'
export const INSPECT_LIMIT = 32
export const FULL_INSPECT_LIMIT = 160
export const PROBE_TOOL = 'review_probe'
export const PROBE_LIMIT = 12
const inspectionLimit=run=>run.depth==='full'?FULL_INSPECT_LIMIT:INSPECT_LIMIT
const OPS = ['read','glob','grep','git_status','git_log','git_diff']
const privatePath = path => typeof path === 'string' && path.split(/[\\/]/).some(part =>
  /^(?:\.git|\.env(?:\..*)?|\.ssh|\.aws|\.gnupg|credentials(?:\..*)?|secrets?(?:\..*)?|id_rsa|id_ed25519)$/i.test(part))
const reject = text => ({ok:false,rejected:true,text})
const refOK = value => typeof value === 'string' && /^(?:HEAD(?:~[1-9][0-9]{0,3})?|[0-9a-f]{7,40})$/i.test(value)

export const INSPECT_PARAMETERS = {
  type:'object', additionalProperties:false, required:['operation'],
  properties:{
    operation:{type:'string',enum:OPS,description:'Read source, list/search files, inspect git status/log/diff. No shell or writes.'},
    path:{type:'string',description:'Project-relative file path; required for read and git_diff, optional for grep.'},
    pattern:{type:'string',description:'Glob or regular expression for glob/grep.'},
    startLine:{type:'number'},endLine:{type:'number'},
    base:{type:'string',description:'Optional exact commit SHA, HEAD or HEAD~N for git_diff (default HEAD).'},
    head:{type:'string',description:'Optional exact commit SHA or HEAD; omit to inspect working tree.'},
  },
}

function gitEvidence(root,args) {
  const op=args.operation
  // Do not allow the reviewer to inspect a parent repository outside the session workspace.
  const common=['--literal-pathspecs','-C',root,'-c','core.fsmonitor=false','-c','core.hooksPath=/dev/null']
  const run=tail=>spawnSync('git',[...common,...tail],{encoding:'utf8',timeout:6000,maxBuffer:512*1024,
    env:{...process.env,GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_PAGER:'cat'}})
  try {
    const top=run(['rev-parse','--show-toplevel'])
    if(top.status!==0 || realpathSync(top.stdout.trim())!==realpathSync(root)) return reject('Git repository root is not the workspace root.')
    let tail
    if(op==='git_status')tail=['status','--porcelain=v1','--untracked-files=normal']
    else if(op==='git_log')tail=['log','-n','12','--format=%h %s','--no-decorate']
    else {
      if(!args.path || !resolveInsideRoot(root,args.path) || privatePath(args.path))return reject('git_diff requires a non-private project-relative path.')
      if(args.base!==undefined&&!refOK(args.base)||args.head!==undefined&&!refOK(args.head))return reject('Only exact SHA, HEAD or HEAD~N revisions are allowed.')
      tail=['diff','--no-ext-diff','--no-textconv','--no-renames',args.base||'HEAD',...(args.head?[args.head]:[]),'--',args.path]
    }
    const result=run(tail)
    if(result.status!==0 || result.error)return reject('Git inspection failed or exceeded its bound.')
    const text=String(result.stdout||'')
    return {ok:true,rejected:false,text:text.length>24000?text.slice(0,24000)+'\n[Diff/output truncated; inspect a narrower range.]':text||'[No changes/results]'}
  }catch{return reject('Git inspection unavailable.')}
}

// An incomplete page stays blocking until every requested line was actually sent
// to the reviewer from the same file version. Keep the original trace immutable.
export function pendingReviewReads(trace) {
  const reads=trace.filter(r=>r.tool==='read'&&r.ok&&r.resultAvailable).map(r=>r.evidence).filter(Boolean)
    .sort((a,b)=>a.startLine-b.startLine)
  const missing=new Set()
  for(const page of reads){
    if(page.selectionComplete!==false)continue
    let next=page.startLine
    for(const r of reads){
      if(r.path!==page.path||!page.sha256||r.sha256!==page.sha256||r.startLine>next)continue
      const end=r.selectionComplete===true?r.endLine:r.deliveredEndLine
      if(Number.isInteger(end))next=Math.max(next,end+1)
    }
    if(!Number.isInteger(next)||!Number.isInteger(page.endLine)||next<=page.endLine)missing.add(page.path+' (first missing line '+next+')')
  }
  return [...missing]
}

export function inspectIndependent(run,args) {
  args=args||{}
  if(!run?.root || !run.enabled)return reject('Independent local evidence is unavailable.')
  if((run.trace.length-run.trace.filter(r=>r.tool===PROBE_TOOL).length)>=inspectionLimit(run))return reject('Inspection budget reached; report the evidence and gaps.')
  const op=args?.operation
  let result
  if(!OPS.includes(op))result=reject('Unsupported inspection operation.')
  else if(privatePath(args.path) || (args.path && (()=>{try{const abs=resolveInsideRoot(run.root,args.path);return !!abs&&privatePath(relative(realpathSync(run.root),realpathSync(abs)))}catch{return false}})()))result=reject('Private credential paths are not review evidence.')
  else if(op==='read' && typeof args.path !== 'string')result=reject('read requires a source path.')
  else if(op==='grep' && (!args.path || !resolveInsideRoot(run.root,args.path)))result=reject('grep requires a bounded project-relative source directory or file.')
  else if(op.startsWith('git_'))result=gitEvidence(run.root,args)
  else if(op==='read')result=toolRead(run.root,args,true)
  else result=executeReadOnlyTool(run.root,op,args)
  if(op==='grep' && result.ok)result={...result,text:String(result.text).split('\n').filter(line=>!privatePath(line.split(':')[0])).join('\n')}
  const row={tool:op,args:{...args},ok:result.ok===true&&!result.rejected,rejected:result.rejected===true,
    resultAvailable:op==='read'&&result.ok===true&&!!result.evidence?.sha256,
    resultLines:String(result.text||'').split('\n').length,evidence:result.evidence||null}
  run.trace.push(row)
  run.onEvent?.({kind:'tool',tool:op,target:args.path||args.pattern||op,ok:row.ok})
  const ev=row.evidence
  const resumeRead=ev?.deliveredEndLine>=ev?.startLine
    ? {operation:'read',path:ev.path,startLine:ev.deliveredEndLine+1,endLine:ev.endLine} : null
  return {ok:row.ok,text:result.text,...(resumeRead?{resumeRead}:{}),...(row.resultAvailable?{evidenceRef:result.evidence.ref,sha256:result.evidence.sha256}:{}),remaining:inspectionLimit(run)-(run.trace.length-run.trace.filter(r=>r.tool===PROBE_TOOL).length)}
}

// A reviewer may author a diagnostic program and run it, but never modify the
// Worker's source. Each probe gets a fresh scratch filesystem and no network.
// No unsandboxed fallback, including on hosts without bubblewrap.
const uiActionSchema={type:'object',additionalProperties:false,required:['tool','arguments'],properties:{appName:{type:'string',description:'Accessible app or bundle name to inspect before targeting a control.'},tool:{type:'string',enum:['click','press_key','type_text']},arguments:{type:'object',additionalProperties:true}},description:'Desktop acceptance: after script launches the actual app and returns, perform one Computer Use action (e.g. click with name and role) and attach before/after screenshots.'}
export const PROBE_PARAMETERS={
 type:'object',additionalProperties:false,required:['description','script'],
 properties:{uiAction:uiActionSchema,uiActions:{type:'array',minItems:1,maxItems:4,items:uiActionSchema,description:'Use instead of uiAction to test a sequence in one app instance. Returns initial screenshot and one screenshot after each confirmed action.'},inputs:{type:'array',maxItems:96,items:{type:'string'},description:'Additional project files required by the program, relative paths. Previously inspected files are included.'},surface:{type:'string',enum:['code','browser','desktop'],description:'GUI uses a private virtual display and the configured stdio computer-use MCP binary. Browser executable is /opt/google/chrome/chrome. No host desktop or external network.'},description:{type:'string',description:'Specific behavior or requirement under test.'},
 script:{type:'string',description:'Bash script, run from /workspace (read-only). Write temporary programs into /scratch, e.g. via a heredoc. No project writes.'}}
}
const MARKER='__WISH_REVIEW_PROBE_STARTED__\n'
function probeMounts(run,probe){
 const args=['--unshare-all','--die-with-parent','--new-session','--clearenv','--proc','/proc','--dev','/dev','--tmpfs','/tmp','--tmpfs','/scratch','--tmpfs','/workspace']
 for(const path of ['/usr','/bin','/lib','/lib64','/etc/ld.so.cache','/etc/localtime'])args.push('--ro-bind-try',path,path)
 const inputs=probe.inputs??[]
 if(!Array.isArray(inputs)||inputs.length>96)throw new Error('invalid-probe-inputs')
 const files=new Set([...run.trace.filter(r=>r.resultAvailable&&r.evidence?.path).map(r=>r.evidence.path),...inputs])
 for(const name of files){
   const path=resolveInsideRoot(run.root,name)
   if(!path||typeof name!=='string'||normalize(name)!==name||privatePath(name)||!statSync(path).isFile())throw new Error('unsafe-or-missing-probe-input')
   args.push('--ro-bind',realpathSync(path),'/workspace/'+name)
 }
 args.push('--remount-ro','/workspace','--setenv','PATH','/usr/local/bin:/usr/bin:/bin','--setenv','HOME','/scratch','--setenv','TMPDIR','/scratch','--setenv','PYTHONDONTWRITEBYTECODE','1','--setenv','PYTEST_ADDOPTS','-p no:cacheprovider','--chdir','/workspace')
 const prefix=[]
 let setup=''
 if(probe.surface&&probe.surface!=='code'){
   const cfg=run.ui
   if(!['browser','desktop'].includes(probe.surface)||!cfg?.binary||!isAbsolute(cfg.binary)||!/^[a-f0-9]{64}$/.test(cfg.sha256||'')||createHash('sha256').update(readFileSync(cfg.binary)).digest('hex')!==cfg.sha256)throw new Error('ui-runtime-unavailable-or-hash-mismatch')
   args.push('--dir','/dev/shm','--setenv','GDK_BACKEND','x11','--setenv','GTK_A11Y','always','--setenv','NO_AT_BRIDGE','0','--setenv','XDG_SESSION_TYPE','x11','--ro-bind',realpathSync(cfg.binary),'/opt/autopilot/computer-use-linux','--setenv','AUTOPILOT_COMPUTER_USE','/opt/autopilot/computer-use-linux','--dir','/run/user','--setenv','XDG_RUNTIME_DIR','/scratch/runtime')
   for(const path of ['/etc/fonts','/etc/passwd','/etc/group','/etc/alternatives/awk','/etc/dbus-1','/etc/machine-id','/etc/X11','/var/lib/xkb'])args.push('--ro-bind-try',path,path)
   if(probe.uiAction)args.push('--ro-bind',fileURLToPath(new URL('../runtime/review_computer_use.py',import.meta.url)),'/opt/autopilot/review_computer_use.py')
   if(probe.surface==='browser')args.push('--ro-bind','/opt/google/chrome','/opt/google/chrome')
   setup="gdbus call --session --dest org.a11y.Bus --object-path /org/a11y/bus --method org.freedesktop.DBus.Properties.Set org.a11y.Status IsEnabled '<true>' >/dev/null || exit 125; "
   prefix.push('/usr/bin/xvfb-run','-a','-s','-screen 0 1280x960x24 -extension GLX','-e','/scratch/xvfb.log','/usr/bin/dbus-run-session','--')
 }
 const collect=probe.uiAction
   ? '/bin/bash -c "$1" 1>&2 || exit $?; exec /usr/bin/python3 -I /opt/autopilot/review_computer_use.py "$2"'
   : '/bin/bash -c "$1"; rc=$?; f=/scratch/acceptance.png; if test -f "$f" && test "$(stat -c %s "$f")" -le 524288; then printf "\n__AUTOPILOT_IMAGE__"; base64 -w0 "$f"; fi; exit "$rc"'
 return [...args,'--','/bin/bash','-c','set -eu; mkdir -p -m 700 /scratch/runtime; mkdir -p /tmp/.X11-unix; '+ 'exec "$@"','probe',...prefix,'/bin/bash','-c',setup+'printf "%s\n" __WISH_REVIEW_PROBE_STARTED__; '+collect,'review-probe']
}
const probeImageAllowed=args=>['desktop','browser'].includes(args.surface)
export async function runIndependentProbe(run,args,{signal,onImage}={}){
 if(!run?.enabled||run.depth!=='full'||!run.root)return reject('Only the active full Goal reviewer can execute probes.')
 if(typeof args?.description!=='string'||!args.description.trim()||typeof args?.script!=='string'||!args.script.trim()||args.script.length>16000)return reject('Provide a specific description and a bounded verification script.')
 const actions=args.uiActions??(args.uiAction?[args.uiAction]:[])
 if(!Array.isArray(actions)||actions.length>4||args.uiActions&&(!actions.length||args.uiAction)||
    actions.some(a=>!['desktop','browser'].includes(args.surface)||!['click','press_key','type_text'].includes(a?.tool)||!a.arguments||typeof a.arguments!=='object'||Array.isArray(a.arguments)||JSON.stringify(a).length>4000))return reject('Invalid Computer Use action.')
 const attempts=run.trace.filter(r=>r.tool===PROBE_TOOL).length
 if(attempts>=PROBE_LIMIT||run.probeRunning)return reject('Probe budget or concurrency limit reached.')
 const ref='probe:'+(attempts+1),started=Date.now()
 run.probeRunning=true
 let result
 const heartbeat=setInterval(()=>run.onActivity?.(),10000);heartbeat.unref?.()
 try{
   const command=probeMounts(run,{...args,uiAction:actions.length>0})
   const inputs=[...new Set(args.inputs||[])].map(path=>({path,sha256:artifactHash(run.root,path)}))
   if(inputs.some(row=>!row.sha256))throw Error('probe-input-unavailable')
   result=await new Promise(resolve=>execFile('/usr/bin/bwrap',[...command,args.script,...(actions.length?[JSON.stringify(actions)]:[])],{encoding:'utf8',timeout:120000,maxBuffer:5*1024*1024,signal},(error,stdout,stderr)=>{
     let raw=String(stdout),actionResult
     if(actions.length && !error){
       const match=raw.match(/^__WISH_CUA__(.+)$/m)
       if(match){try{actionResult=JSON.parse(match[1]);raw=raw.slice(0,match.index)}catch{}}
     }
     const [output,png]=raw.split('\n__AUTOPILOT_IMAGE__')
     const offset=output.indexOf(MARKER),launched=offset>=0
     const body=launched?output.slice(offset+MARKER.length):output
     const exitCode=launched?(error?typeof error.code==='number'?error.code:null:0):null
     resolve({launched,exitCode,actionResult,image:png||null,stdout:body.slice(0,24000),stderr:String(stderr).slice(0,12000),...(!launched||exitCode===null?{reason:error?.code||'sandbox-unavailable'}:{})})
   }))
   if(inputs.some(row=>artifactHash(run.root,row.path)!==row.sha256))throw Error('probe-input-changed')
   result.inputs=inputs
 }catch(error){result={launched:false,exitCode:null,stdout:'',stderr:String(error.message),reason:'sandbox-unavailable'}}
 finally{clearInterval(heartbeat);run.probeRunning=false}
 const actionResult=result.actionResult;delete result.actionResult
 const encoded=result.image;delete result.image
 async function save(encoded,name){
   if(!encoded||!probeImageAllowed(args)||!run.attachments)return
   const data=Buffer.from(encoded,'base64')
   if(data.length<=524288&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'){
     try{const attachment=await run.attachments.saveImage({data,mediaType:'image/png',name});onImage?.(data);return attachment}catch{}
   }
 }
 const frames=[]
 if(actions.length&&actionResult?.frames?.length===actions.length+1&&actionResult.steps?.length===actions.length&&
   actions.every((a,i)=>actionResult.steps[i]?.confirmed===true&&actionResult.steps[i].tool===a.tool)){
   for(const [i,frame] of actionResult.frames.entries())frames.push(await save(frame,i===0?'acceptance-before.png':i===actions.length?'acceptance.png':'acceptance-step-'+i+'.png'))
 }
 const beforeAttachment=frames[0],attachment=frames.at(-1)||await save(encoded,'acceptance.png')
 const confirmed=frames.length&&frames.every(Boolean)&&actionResult.steps.some(s=>s.changed)
 const interaction=confirmed?{beforeAttachment,uiAction:actions[0].tool,steps:actionResult.steps,intermediateAttachments:frames.slice(1,-1)}:{}
 const completed=result.launched&&Number.isInteger(result.exitCode)
 const receipt={ref,surface:args.surface||'code',scriptSha256:createHash('sha256').update(args.script).digest('hex'),description:args.description.slice(0,500),...(attachment?{afterAttachment:attachment}:{}),...interaction,...result,completed,ms:Date.now()-started}
 run.trace.push({tool:PROBE_TOOL,args:{description:receipt.description,scriptSha256:receipt.scriptSha256},ok:completed,resultAvailable:completed,evidence:null,probe:{...receipt,stdout:receipt.stdout.slice(0,2500),stderr:receipt.stderr.slice(0,2500)}})
 run.onEvent?.({kind:'tool',tool:PROBE_TOOL,target:receipt.description,ok:completed&&receipt.exitCode===0,ms:receipt.ms})
 return {ok:completed,...receipt,...(attachment?{attachment}:{}),remaining:PROBE_LIMIT-attempts-1}
}
