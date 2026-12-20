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
// Primary use in the handbook, not an execution order. The runtime can reuse
// a principle at more than one point in a task.
const phases={
 scope:['01 需求与边界','写清实际目标、约束和不做项。可逆细节由队长决定，缺少授权的动作保留为缺口。','automate-me figure-it-out how in-your-own-words poteto-help poteto-mode recall reframe sharpen why never-block-on-the-human','5 6 7 10 12 13+ 16+'],
 plan:['02 规划与分工','逐项给出负责人、读写范围、最小检查和依赖。独立工作并行，共享写入先约定顺序。','multi-phase-plan autonomous-run autopilot-full autopilot-stack architect arena swarm poteto-agent separate-before-serializing-shared-state model-the-domain foundational-thinking sequence-verifiable-units statechart','11 15'],
 explore:['03 取证与原型','先查真实入口。记录可区分假设的最小实验、反例和判定结果，保留失败样本。','trace-forensics runtime-forensics investigation prototype hillclimb perf-issue eval benchmark-checklist interrogate explain-the-number exhaust-the-design-space redesign-from-first-principles','1 14'],
 build:['04 开发与精简','交付一个可运行的完整路径。检查接口、调用方和异常行为，保留必要注释和许可。','feature refactoring authoring-a-skill build-the-lever boundary-discipline type-system-discipline migrate-callers-then-delete-legacy-apis laziness-protocol subtract-before-you-add minimize-reader-load typescript-best-practices no-comments','2 16 21'],
 visual:['05 视觉与交互','对齐相同视口、数据和状态。比较操作前后画面、输入响应及出错恢复，分开记录未检项目。','visual-parity make-bot-ui experience-first',''],
 repair:['06 排错与恢复','先复现，在首个偏差处验证。两次失败后检查共同前提，修复后重跑原检查并覆盖相邻情形。','bug-fix correct attack-the-premise fix-root-causes make-operations-idempotent encode-lessons-in-structure reproduce-and-fix-issues triage-issue-reports setup-benny reproduce-automation-prompt triage-automation-prompt','17 19 20'],
 verify:['07 测试与复核','验证用户可观察的行为，独立尝试反例。把覆盖范围、实际命令、通过数、未验证项分别交接。','tdd blast-radius create-formal-verification-skill create-verification-skill maintain-formal-verification-skill maintain-verification-skill prove-it-works test-behavior-not-implementation comment-sicko','3 4 18'],
 deliver:['08 验收与交接','逐项核对原目标和当前交付物。需要终验时由 Codex Desktop 一次执行，报告实际证据和剩余缺口。发布仍需授权。','babysit opening-a-pr shipping worker outcome-oriented-execution show-me-your-work bro ketchup ketchup-video teach technical-writing unslop','8 22'],
 maintain:['09 接续与改进','从最后一个可验证节点接续。把重复问题固化为检查，废止无效指令。暂停、发布与清理均尊重权限。','pause-safely session-pickup worktree-cleanup guard-the-context-window no-prose reflect setup-pstack','9 13'],
 reference:['参考与环境','保留原文便于查阅。参考材料不会自行执行，也不会扩大工具权限。','','']
}
const phaseOf=new Map()
for(const [key,fields] of Object.entries(phases)){
 const [ids,leo]=fields.splice(2)
 for(const id of [...ids.split(' ').filter(Boolean).map(id=>rules[id]?id:'principle-'+id),...leo.split(' ').filter(Boolean).map(id=>'Leo '+id)]){
  assert(!phaseOf.has(id),id)
  phaseOf.set(id,key)
 }
}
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
assert.equal(phaseOf.size,114)
for(const item of list){
 item.phase=item.group==='guide'?'reference':phaseOf.get(item.method||item.id)
 assert(item.phase,item.id)
 if(item.group==='leo'&&item.match[0]==='interview')item.quiet=true
}
const html=read('./poteto-handbook.html').replace('<!--DATA-->',()=>JSON.stringify({license,list,version,revision,phases}).replaceAll('<','\\u003c'))
writeFileSync(local('../../docs/POTETO.html'),html)
console.log('Verified',revision,'documents',list.length,'rules',Object.keys(rules).length)
