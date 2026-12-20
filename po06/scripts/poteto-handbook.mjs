// node po06/scripts/poteto-handbook.mjs /path/to/cursor-plugins
import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {selectMethods} from '../lib/poteto.js'

const local=path=>new URL(path,import.meta.url)
const read=path=>readFileSync(local(path),'utf8')
const {revision,version,rules}=JSON.parse(read('../lib/pstack.json'))
const git=(...args)=>execFileSync('git',['-C',process.argv[2],...args],{encoding:'utf8'})
const paths=git('ls-tree','-r','--name-only',revision,'--','pstack/').trim().split('\n')
const source=path=>git('show',revision+':pstack/'+path)
const license=source('LICENSE')
assert.match(license,/MIT License/)
assert.equal(JSON.parse(source('plugin.json')).version,version)
const base='https://github.com/cursor/plugins/blob/'+revision+'/pstack/'
const contents=Object.fromEntries(paths.filter(p=>p.endsWith('.md')&&!p.includes('/scripts/test/')).map(p=>[p.slice(7),source(p.slice(7))]))
const list=[]
for(const [id,r] of Object.entries(rules)){
 const original=contents[r.path]
 assert.equal(createHash('sha256').update(original).digest('hex'),r.hash,r.path)
 for(const role of r.roles)assert.equal(selectMethods(role,'[p:'+id+']')[0],id)
 list.push({...r,id,original,url:base+r.path})
 delete contents[r.path]
}
for(const [path,original] of Object.entries(contents)){
 assert(!path.endsWith('/SKILL.md')&&!path.includes('/playbooks/'),path)
 list.push({id:path,title:path.split('/').pop(),group:'guide',original,url:base+path})
}
for(const [id,r] of Object.entries(JSON.parse(read('../lib/poteto.json')))){
 list.push({id:'Leo '+id,group:'leo',title:r.label,prompt:r.steps,original:r.quote,url:r.source,roles:[r.role],match:[r.focus||r.when]})
}
let group
for(const line of read('../../docs/POTETO-SOURCES.md').split('\n')){
 if(line.startsWith('## '))group={'长文':'essay','访谈和演示':'video','提示词与方法':'post'}[line.slice(3)]
 if(!line.startsWith('- '))continue
 const [,date,title,url,method]=line.match(/^- (\S+) \[(.+)\]\((https:\/\/[^)]+)\) · .([^\s]+).$/)
 const r=rules[method]
 assert(r&&group&&/^https:\/\/(x\.com\/poteto\/status\/\d+|www\.youtube\.com\/watch\?v=[\w-]+)$/.test(url),line)
 list.push({id:date+' · '+method,group,title,url,prompt:r.prompt,roles:r.roles,method})
}
for(const [id,n] of Object.entries({post:39,video:10,essay:8,playbooks:22,principles:24,skills:36,benny:3,support:5,leo:24}))
 assert.equal(list.filter(r=>r.group===id).length,n,id)
const html=read('./poteto-handbook.html').replace('<!--DATA-->',()=>JSON.stringify({license,list,version,revision}).replaceAll('<','\\u003c'))
writeFileSync(local('../../docs/POTETO.html'),html)
console.log('Verified',revision,'documents',list.length,'rules',Object.keys(rules).length)
