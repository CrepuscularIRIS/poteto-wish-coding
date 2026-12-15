// DSH spawn sessions inherit cwd. Scoped writers use native edit/write and
// a read-only test sandbox. Unscoped writers retain the host shell exclusively.
import {lstatSync,realpathSync,readFileSync} from 'node:fs'
import {dirname,isAbsolute,relative,resolve,sep} from 'node:path'

export const contains=(root,path)=>path===root||path.startsWith(root+sep)
// A linked checkout must point back to a repository under the session cwd.
// Check both ends of Git's registration without running project hooks.
export function projectRoot(cwd,workspace){
 const base=realpathSync(cwd)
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
 if(!path||isAbsolute(path)||contains('..',path)||path.split(sep).includes('.git'))throw Error('writeRoot must be inside the workspace')
 let current=base
 for(const part of path.split(sep)){
  current=resolve(current,part)
  const stat=lstatSync(current,{throwIfNoEntry:false})
  if(stat&&(stat.isSymbolicLink()||!stat.isDirectory()&&(!stat.isFile()||stat.nlink!==1)))throw Error('writeRoot cannot use links or special files')
 }
 return path
}
export function canEdit(cwd,root,args){
 try{return args?.sandbox_permissions!=='require_escalated'&&contains(root,checkedPath(cwd,args?.file_path))}
 catch{return false}
}

const quote=s=>"'"+s.replaceAll("'","'\\''")+"'"
export function testCommand(cwd,command){
 if(process.platform!=='linux'||!cwd||typeof command!=='string'||!command.trim()||command.length>4000||command.includes('\0'))throw Error('isolated test requires Linux, a workspace and a command')
 const base=realpathSync(cwd)
 if(base==='/')throw Error('a project directory is required')
 return '/usr/bin/bwrap --die-with-parent --new-session --unshare-all --clearenv '+
  '--ro-bind /usr /usr --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 '+
  '--dev /dev --proc /proc --tmpfs /tmp --setenv HOME /tmp --setenv PATH /usr/bin:/bin '+
  '--ro-bind '+quote(base)+' /project --chdir /project -- /bin/sh -c '+quote(command)
}
