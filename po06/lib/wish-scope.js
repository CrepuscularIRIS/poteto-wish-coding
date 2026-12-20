// Worker paths and isolated test execution. No fallback to an unrestricted shell.
import {homedir} from 'node:os'
import {lstatSync,realpathSync,readFileSync,readdirSync,readlinkSync,writeFileSync} from 'node:fs'
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path'

export const contains=(root,path)=>path===root||path.startsWith(root+sep)
// A linked checkout must point back to a repository under the session cwd.
// Check both ends of Git's registration without running project hooks.
export function projectRoot(cwd,workspace){
 const base=realpathSync(cwd)
 if(base==='/'||base===homedir())throw Error('a project directory is required')
 if(!workspace||workspace===base)return base
 if(typeof workspace!=='string'||!isAbsolute(workspace)||workspace!==realpathSync(workspace)||/[\x00-\x1f]/.test(workspace))throw Error('workspace must be a canonical absolute path')
 if(contains(base,workspace)){
  checkedPath(base,workspace)
  if(!lstatSync(workspace).isDirectory())throw Error('workspace must be a directory')
  return workspace
 }
 const read=path=>{
  const stat=lstatSync(path,{throwIfNoEntry:false})
  if(!stat?.isFile()||stat.size>8192||realpathSync(path)!==path)throw Error('workspace is not a registered Git worktree')
  return readFileSync(path,'utf8').trim()
 }
 const pointer=resolve(workspace,'.git')
 const link=read(pointer).match(/^gitdir: (.+)$/)
 if(!link)throw Error('invalid worktree registration')
 const admin=resolve(workspace,link[1])
 const common=dirname(dirname(admin))
 if(!contains(base,common)||!common.endsWith(sep+'.git')||dirname(admin)!==resolve(common,'worktrees')||
    resolve(admin,read(resolve(admin,'commondir')))!==common||resolve(admin,read(resolve(admin,'gitdir')))!==pointer)
  throw Error('workspace must be a registered worktree of a repository inside this session')
 return workspace
}

export function checkedPath(cwd,value){
 if(!cwd||typeof value!=='string'||!value.trim()||/[\x00-\x1f\\*?]/.test(value)||value.split('/').includes('..')||value.startsWith('~'))throw Error('invalid writeRoot or file path')
 const base=realpathSync(cwd)
 const path=relative(base,resolve(base,value))
 if(!path||isAbsolute(path)||contains('..',path)||path.split(sep).some(privateName))throw Error('writeRoot must be inside the workspace')
 let current=base
 for(const part of path.split(sep)){
  current=resolve(current,part)
  const stat=lstatSync(current,{throwIfNoEntry:false})
  if(stat&&(stat.isSymbolicLink()||!stat.isDirectory()&&(!stat.isFile()||stat.nlink!==1)))throw Error('writeRoot cannot use links or special files')
 }
 return path
}
const privateName=name=>/^(?:\.git|\.agent-teams|\.ssh|\.aws|\.gnupg|\.dsh|\.codex|\.npmrc|\.netrc|\.env(?:\..*)?)$/i.test(name)
export function canEdit(cwd,root,args){
 try{
  const path=checkedPath(cwd,args?.file_path)
  return (!args.sandbox_permissions||args.sandbox_permissions==='use_default')&&(!root||contains(root,path))
 }catch{return false}
}

export function canRead(cwd,workspace,name,args){
 const filters=[args.glob,args.include,name.endsWith('glob')?args.pattern:null].flat()
 if(filters.some(f=>f!=null&&(typeof f!=='string'||/^!?(?:\/|~)/.test(f)||f.split('/').some(p=>p==='..'||privateName(p)))))return false
 return [args.file_path,args.path,args.directory,args.cwd].every(value=>{
  if(value==null)return true
  if(typeof value!=='string'||!value.trim()||value.split('/').includes('..'))return false
  return [cwd,workspace].some(root=>{
   if(!root||root!==cwd&&!isAbsolute(value))return false
   try{
    if(resolve(root,value)===realpathSync(root))return /glob|grep/.test(name)
    return !!checkedPath(root,value)
   }catch{return false}
  })
 })
}

// DSH already puts each bash call in its own systemd scope. The shell sees
// cgroupfs read-only. Only lower limits on this host's scope bearing our nonce.
export function armTestScope(id){
 const uid=process.getuid()
 const parent='/sys/fs/cgroup/user.slice/user-'+uid+'.slice/user@'+uid+'.service/app.slice'
 const prefix='dsh-subprocess-'+process.pid+'-'
 let deadline
 const expires=Date.now()+90000
 const watch=setInterval(()=>{
  if(Date.now()>expires)return clearInterval(watch)
  let entries
  try{entries=readdirSync(parent)}catch{return}
  for(const dir of entries){
   if(!dir.startsWith(prefix)||!/^[0-9a-f]+\.scope$/.test(dir.slice(prefix.length)))continue
   const path=parent+'/'+dir+'/'
   try{
    const owned=()=>readFileSync(path+'cgroup.procs','utf8').trim().split('\n').some(pid=>{
     try{return /^\d+$/.test(pid)&&readFileSync('/proc/'+pid+'/cmdline','utf8').includes(id)}catch{return false}
    })
    if(!owned())continue
    clearInterval(watch)
    for(const [file,limit] of [['cpu.max',2],['memory.swap.max',0],['memory.max',2147483648],['pids.max',128]]){
     const [value,period]=readFileSync(path+file,'utf8').trim().split(' ')
     const cap=limit*Number(period||1)
     if(value==='max'||Number(value)>cap)writeFileSync(path+file,period?cap+' '+period:String(cap))
    }
    deadline=setTimeout(()=>{
     try{if(owned())writeFileSync(path+'cgroup.kill','1')}catch{}
    },75000)
    return
   }catch{/* A disappearing scope or unavailable controller cannot authorize a test. */}
  }
 },75)
 return ()=>{clearInterval(watch);clearTimeout(deadline)}
}

const quote=s=>"'"+s.replaceAll("'","'\\''")+"'"
export function testCommand(cwd,command,receipt){
 return boundedCommand(cwd,command,receipt)
}
export function workspaceCommand(cwd,root,command,receipt){
 if(root!=='.')root=checkedPath(cwd,root)
 return boundedCommand(cwd,command,receipt,root)
}
function boundedCommand(cwd,command,receipt,root){
 if(process.platform!=='linux'||!cwd||typeof command!=='string'||!command.trim()||command.length>4000||command.includes('\0'))throw Error('isolated test requires Linux, a workspace and a command')
 const base=realpathSync(cwd)
 if(base==='/'||base===homedir()||!base.startsWith('/')||/[\x00-\x1f]/.test(base))throw Error('a project directory is required')
 const masks=readdirSync(base).filter(privateName).map(name=>{
  const path=quote('/project/'+name)
  const st=lstatSync(resolve(base,name))
  if(st.isDirectory())return '--tmpfs '+path+' --remount-ro '+path
  if(st.isFile())return '--ro-bind /dev/null '+path
  // Worktree environment links pointing into a host home are already absent in the namespace.
  if(st.isSymbolicLink()){
   const target=readlinkSync(resolve(base,name))
   if(isAbsolute(target)&&contains(homedir(),resolve(target)))return ''
  }
  throw Error('cannot mask private project link')
 })
 let setup='',mounts='--ro-bind '+quote(base)+' /project'
 if(root){
  const dir=resolve(base,root)
  if(root==='.'){
   const area=resolve(base,'.wish-work')
   if(lstatSync(area,{throwIfNoEntry:false})){
    checkedPath(base,area)
    masks.push('--ro-bind '+quote(area)+' /project/.wish-work')
   }
  }
  const stat=lstatSync(dir,{throwIfNoEntry:false})
  if(stat?!stat.isDirectory():/\.[^/]+$/.test(dir))throw Error('wish_exec requires an assigned directory. Use edit for single files.')
  if(!stat)setup='/usr/bin/mkdir -p -- '+quote(dir)+'; '
  // Only the assigned directory is writable. Keep the host HOME, sockets and
  // credentials out of the networked process. Preserve system DNS and TLS.
  const networkFiles=['/etc/resolv.conf','/etc/hosts','/etc/nsswitch.conf','/etc/ssl/certs','/etc/ca-certificates','/etc/passwd','/etc/group']
  mounts=(root==='.'?'':mounts+' ')+'--bind '+quote(dir)+' '+quote(resolve('/project',root))+
   ' --share-net '+networkFiles.filter(path=>lstatSync(path,{throwIfNoEntry:false})).map(path=>'--ro-bind '+quote(realpathSync(path))+' '+path).join(' ')
 }
 // A scope tracks every descendant. Verify the delegated limits before starting any project code.
 const isolated='set -eu; cg=/sys/fs/cgroup$(/usr/bin/cut -c4- /proc/self/cgroup); '+
  'bounded(){ local cpu period; read -r cpu period < "$cg/cpu.max" || return 1; '+
  '[[ $cpu != max && $cpu -le $((2*period)) ]] && [ "$(<"$cg/memory.max")" -le 2147483648 ] && [ "$(<"$cg/pids.max")" -le 128 ] && [ "$(<"$cg/memory.swap.max")" = 0 ]; }; '+
  'for i in {1..60}; do bounded 2>/dev/null && break; /usr/bin/sleep 0.05; done; '+
  'bounded 2>/dev/null || { echo "Missing test resource limits" >&2; exit 125; }; '+
  setup+'exec /usr/bin/timeout -k 3s 70s /usr/bin/bwrap --die-with-parent --new-session --unshare-all --clearenv '+
  '--ro-bind /usr /usr --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 '+
  '--dev /dev --proc /proc --tmpfs /tmp --setenv HOME /tmp --setenv PATH /usr/bin:/bin '+
  mounts+' '+masks.join(' ')+' --chdir /project -- /bin/bash --noprofile --norc -eo pipefail -c '+quote(command)
 const run='/bin/bash --noprofile --norc -c '+quote(isolated)
 return withReceipt(run,receipt)
}

// Use the host only for an explicit, live Full Access grant. Never as a sandbox retry.
export function hostCommand(command,receipt){
 if(typeof command!=='string'||!command.trim()||command.length>4000||command.includes('\0'))throw Error('Invalid host command')
 return withReceipt('/bin/bash --noprofile --norc -eo pipefail -c '+quote(command),receipt)
}
function withReceipt(run,receipt){
 if(!receipt)return run
 // Keep the exit status after capped output, even on failure.
 return '/bin/bash --noprofile --norc -c '+quote('set -o pipefail; '+run+' 2>&1 | /usr/bin/tail -c 12000; rc=$?; printf "\\n%s:%s\\n" '+quote(receipt)+' "$rc"; exit "$rc"')
}

// Reject known namespace mistakes before starting any process. A failed test
// that actually ran must still be rerun; never infer success from stderr.
export function checkLocationProblem(cwd,command){
 const commands=command.split(/[;&|\n]/).map(s=>s.trim())
 for(const line of commands){
  const match=line.match(/^(?:cd|git\s+-C|ls|stat|cat|find|test\s+-[defrs])\s+(?:-[a-zA-Z]+\s+)*["']?([^"'\s]+)/)
  if(match&&contains(cwd,match[1]))
   return 'Not run. The host workspace is mounted at /project. Use a project-relative source path. Verify behavior here, not Git metadata.'
  if(/^git\s+-C\s+["']?\/project\/?["']?\s+(?:rev-parse|status|branch|log|diff|show|ls-files)\b/.test(line))
   return 'Not run. Root Git metadata is masked inside /project. Use an authorized workspace command for Git discovery. Verify the actual files or behavior with wish_test.'
 }
}

export function testOutcome(result,id,command='',kind='test'){
 const raw=result?.content?.map(x=>x.text||'').join('\n')||''
 const parts=raw.trimEnd().split('\n')
 const marker=parts.findLastIndex(x=>x.startsWith(id+':'))
 const code=marker<0?NaN:Number(parts[marker].slice(id.length+1).match(/^\d{1,3}$/)?.[0])
 const text=parts.filter((_,i)=>i!==marker).join('\n').slice(-5000)
 const incomplete=!Number.isInteger(code)||/still running after|moved to background job/i.test(raw)||code===0&&/exit code: [1-9]/i.test(raw)
 const passed=!incomplete&&code===0&&!result?.isError
 const observed=passed||!incomplete&&code>0&&code<124&&!/bwrap:|Permission denied|not found|failed to (?:connect|start)|unit .*already exists/i.test(raw)
 const outcome={state:passed?'ready':'failed',observed,...Number.isInteger(code)&&{exitCode:code},...code===124&&{timedOut:true},text}
 if(incomplete)outcome.text='No reliable foreground receipt. Do not claim success. '+text
 else if(!passed&&kind==='workspace'){
  if(code===141)outcome.recovery='SIGPIPE under pipefail. Use a bounded read tool or sed -n instead of piping to head.'
  else if(code===1&&/\b(?:grep|rg)\b/.test(command))outcome.recovery='A search can exit 1 on no match. Inspect the failing step. Prefer ops_grep for optional searches.'
  else if(code===128&&/\bgit\b/.test(command))outcome.recovery='Check the Git error and actual repository directory before retrying. The workspace may contain several repositories.'
  else if(code===2)outcome.recovery='Check paths, shell syntax and arguments. Keep independent optional probes separate.'
 }else if(!observed)outcome.text='Incomplete or restricted test. Do not claim success. '+text
 return outcome
}
