import {createHash} from 'node:crypto'
import {openSync,readSync,closeSync,statSync,constants} from 'node:fs'
import {materialPath,readBounded} from './advisor-materials.js'
import {extname,join} from 'node:path'
const hash=data=>createHash('sha256').update(data).digest('hex')
export function captureReviewSubjects(paths,{root,enabled,large=false}={}){
 if(!Array.isArray(paths)||paths.length>8||paths.some(p=>typeof p!=='string'||!p.trim()||p.length>1000))return{ok:false,reason:'invalid-review-subjects',subjects:[]}
 const subjects=[];let left=8*1024*1024
 for(const path of [...new Set(paths)]){
  if(!root||!enabled)return{ok:false,reason:'subject-read-disabled',subjects}
  try{const kind=/\.(png|jpe?g|gif|webp)$/i.test(extname(path))?'image':'file',cap=kind==='image'?5*1024*1024:2*1024*1024
   const read=readBounded(root,path,Math.min(cap,left));left-=read.data.length;subjects.push({path,kind,status:'ready',sha256:hash(read.data)})
  }catch{
   const sha256=large&&artifactHash(root,path)
   if(sha256){subjects.push({path,kind:'artifact',status:'ready',sha256});continue}
   return{ok:false,reason:'review-subject-unavailable',subjects:[...subjects,{path,kind:'file',status:'unavailable',sha256:null}]}}
 }
 return{ok:true,subjects}
}
export function reviewSubjectsCurrent(subjects,options){const now=captureReviewSubjects(subjects.map(s=>s.path),{...options,large:subjects.some(s=>s.kind==="artifact")});return now.ok&&subjects.every(s=>now.subjects.some(n=>n.path===s.path&&n.sha256===s.sha256))}

// Probe inputs can be release binaries, so never load the entire file into memory.
export function artifactHash(root,path){
 try{
  const actual=materialPath(root,path)
  const before=statSync(actual,{bigint:true})
  if(!before.isFile())return null
  const fd=openSync(actual,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try{
   const h=createHash('sha256'),buf=Buffer.allocUnsafe(1024*1024)
   let n,count=0
   while((n=readSync(fd,buf,0,buf.length,null))>0){
    count+=n
    if(count>before.size)return null
    h.update(buf.subarray(0,n))
   }
   const after=statSync(materialPath(root,path),{bigint:true})
   return before.dev===after.dev&&before.ino===after.ino&&before.ctimeNs===after.ctimeNs&&BigInt(count)===before.size?h.digest('hex'):null
  }finally{closeSync(fd)}
 }catch{return null}
}

export function localEvidencePath(home,attachment){
 const digest=/^sha256:([a-f0-9]{64})$/.exec(attachment?.attachmentId)?.[1]
 if(!digest||!home)return null
 const relative=join('attachments','v1','objects',digest.slice(0,2),digest)
 return artifactHash(home,relative)===digest?join(home,relative):null
}
