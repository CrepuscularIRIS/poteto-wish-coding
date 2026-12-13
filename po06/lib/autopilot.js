// PTC routing rules. English excerpts and adaptations are attributed in docs/AUTOPILOT.md.
export const WORKFLOW = [
  '[Poteto Wish Coding · PTC]',
  'Spec: preserve the original wish. Use the Wish evidence already supplied. Ask one question at a time only for a consequential preference, business exception or permission that evidence cannot settle.',
  'Plan: read known files yourself. If a missing fact changes the plan, use autopilot_signal(lookup) with the question and the decision it unlocks. Continue independent work while it runs. Prototype comparable options when observation can decide.',
  'Build: keep one owner per state; migrate in independently testable slices. For performance measure a baseline; for repeated faults encode the invariant. Reproduce the bug before touching the code. Prove each check fails on a real past mistake.',
  'Choose the next action from what happened and what you can verify. A phase name alone does not call an advisor.',
  'On performance work, measure the baseline and remove redundant work. On cleanup, remove duplication under behavioral tests. On stateful code, probe invariants with counterexamples. On migration, preserve observed behavior and consult the original rationale before changing it.',
  'When resuming, summarize changes and pending decisions. When automating a human process, restate the desired outcome, existing workflow and exceptions. Cut steps that do not serve the goal. Explain decisions plainly; keep only comments that explain a non-obvious constraint.',
  'After two failed attempts at the same check, name the shared premise and test it before another fix. Use diagnose only for an unresolved local cause. Use recover only when the experiment contradicts a native Goal assumption. The sidecar checks newly active work in a multi-item plan and a repeated failed command. Continue working while it runs.',
  'Goal: the Goal advisor supplies acceptance criteria for multi-phase or architectural work. The Worker owns the plan and any user clarification.',
  'Finish: inspect real behavior and report evidence in plain language. For an existing render needing polish use consult_task(entry="improve",advisorRoute="polish",images=[...]) with a current preview. Apply changes and compare the same view.',
  'For each PR, check the diff and run the smallest relevant test locally. Record what changed and what you observed. Do not spawn, fork or wake a reviewer for a commit, PR, milestone or evidence update. A review record can be your own verified result.',
  'The Worker verifies ordinary work, every milestone and every continuation round locally. Never request Codex for a TODO, handoff, stage or round. Only when the entire original Goal is delivered, call update_goal(action="complete") with the exact goal_id and revision from get_goal. If the host requests final acceptance, call consult_task(advisorRoute="review",scope="general",question="Check each original Goal criterion against actual deliverables") with evidence and runnable entry points. Use acceptanceSurface=browser or desktop for UI. Resolve findings, then retry completion. Use recheckOf and changed subjectPaths only when requested.',
].join('\n')

export const WISH_RULE = 'If the outcome is ambiguous, restate it separately from the original request. When a professional would add something material, identify the missing decision and a primary source that could settle it. A simple request needs no extra question.'
export const EVENT_PROMPTS = {
  milestone: 'A new item is underway in a multi-item plan. Compare it with the user request, current evidence and domain references. Use concrete names, export shapes and conventions only if established by evidence; otherwise say what to inspect first. Suggest at most one useful missing detail or cheaper check that could change this item. Stay silent with on_track for routine progress.',
  'repeat-check': 'The same command failed twice. Use the recorded observation to propose one small test that distinguishes causes. Do not speculate about source you did not read.',
  lookup: 'Find the fact that changes this decision. Read an actual source. Give the location, what it establishes and any remaining uncertainty.',
  diagnose: 'Compare the two failed attempts at the same check. Suggest one small test whose result would distinguish the two explanations.',
  'goal-contract': 'For each requested outcome, say what to check, what result would count, and when to stop. Preserve the requested scope. Put the short contract in one [do] (Goal acceptance) block.',
  recover: 'The experiment challenges a Goal assumption. Identify the earliest invalid step, evidence to preserve, and the smallest recovery experiment. Include a stop condition.',
}

export const SIGNAL_PARAMETERS = {
  type:'object', additionalProperties:false, required:['kind','question','decision'],
  properties:{
    kind:{type:'string',enum:['lookup','diagnose','recover']},
    question:{type:'string',maxLength:1000},decision:{type:'string',maxLength:700},
    source:{type:'string',enum:['workspace','github'],description:'Lookup only. GitHub searches use public keywords only.'},
    failures:{type:'array',minItems:2,maxItems:2,items:{type:'integer'},description:'Two distinct failed tool result event sequence numbers for the same check.'},
    check:{type:'string',maxLength:300},premise:{type:'string',maxLength:600},
    experiment:{type:['integer','string'],description:'Later experiment result sequence, or a unique verbatim excerpt (at least 12 characters).'},
    consequence:{type:'string',maxLength:600,description:'How the observation invalidates the active Goal plan.'},
  },
}
export function signalRequest(args,events,goal,failed) {
  const str=(value,cap)=>typeof value==='string'&&value.trim()&&value.length<=cap
  if(!args||!SIGNAL_PARAMETERS.properties.kind.enum.includes(args.kind)||!str(args.question,1000)||!str(args.decision,700))return {error:'specific-question-and-decision-required'}
  const {kind,question,decision}=args
  if(kind==='lookup'){
    const source=args.source??'workspace'
    return ['workspace','github'].includes(source)?{kind,question,decision,source}:{error:'invalid-lookup-source'}
  }
  if(!str(args.check,300)||!str(args.premise,600))return {error:'two-failures-and-shared-premise-required'}
  const results=events.filter(e=>['tool/result','tool/ptc-dispatch'].includes(e.type))
  const id=e=>e.data?.message?.toolCallId||e.data?.callId
  const body=e=>(e?.data?.message?.content||e?.data?.content||[]).filter(b=>b.type==='text').map(b=>b.text).join('\n')
  function describesCheck(e){
    const call=e.type==='tool/result'&&id(e)?events.find(x=>x.type==='tool/call'&&x.data?.callId===id(e)):null
    const args=e.data?.arguments||call?.data?.arguments||{}
    return [args.command,args.code,args.description,body(e)].some(v=>typeof v==='string'&&v.includes(requestedCheck))
  }
  const requestedCheck=args.check.trim()
  const observations=results.filter(describesCheck)
  if(args.failures&&!Array.isArray(args.failures))return {error:'invalid-failure-references'}
  const attempts=args.failures?observations.filter(e=>args.failures.includes(e.seq)):observations.slice(-2)
  if(attempts.length!==2||!attempts.every(failed)||attempts[0].type!==attempts[1].type||(id(attempts[0])&&id(attempts[0])===id(attempts[1])))return {error:'distinct-failure-evidence-required'}
  const failures=attempts.map(e=>e.seq)
  if(args.failures&&(!Array.isArray(args.failures)||args.failures.length!==2))return {error:'invalid-failure-references'}
  const request={kind,question,decision,check:requestedCheck,premise:args.premise,failures}
  if(kind==='diagnose')return request
  const matches=results.filter(e=>Number.isInteger(args.experiment)?e.seq===args.experiment:typeof args.experiment==='string'&&args.experiment.length>=12&&body(e).includes(args.experiment))
  const observation=matches.length===1?matches[0]:null
  if(goal?.phase!=='active'||!observation||observation.seq<=Math.max(...failures)||!str(args.consequence,600))return {error:'active-goal-and-later-counterevidence-required'}
  const content=observation.data?.message?.content??observation.data?.content??[]
  const excerpt=Array.isArray(content)?content.filter(b=>b.type==='text').map(b=>b.text).join('\n').slice(-1200):''
  if(!excerpt.trim())return {error:'experiment-output-required'}
  return {...request,experiment:observation.seq,observation:excerpt,consequence:args.consequence}
}

// Match an explicit interaction or acceptance requirement in the Goal, not a project name.
export function goalAcceptanceSurface(objective){
  const text=String(objective||'').split(/[，,；;。\n]/).filter(part=>!/(?:不(?:做|需|用|要求|涉及)|无需|跳过|免做|without|do not|skip|no need for).{0,15}(?:界面|桌面|浏览器|网页|点击|验收|browser|desktop|click|ui)/i.test(part)).join(' ')
  if(!/(?:computer[ -]use|browser[ -]use|点击|点按|交互|按钮|首屏|首启|网页布局|页面布局|UI design|button|操作.{0,12}(?:窗口|界面)|(?:界面|窗口).{0,12}(?:操作|可见|验收|反馈)|(?:桌面|浏览器|网页)验收|验收(?:网页|桌面|浏览器)|click|user.visible|on.screen|interact.{0,20}(?:window|screen|page))/i.test(text))return null
  if(/browser|web\s*(?:app|page)|网页|浏览器/i.test(text))return 'browser'
  if(/desktop|electron|appimage|桌面|windows|首启窗口/i.test(text))return 'desktop'
  return null
}

export function recheckPlan(previous,id,targets,currentHash){
  if(!previous||previous.id!==id)return {error:'current-review-receipt-required'}
  const pending=previous.pending

  if(!Array.isArray(targets)||!targets.length||targets.length>8)return {error:'changed-subject-paths-required'}
  const versions=[]
  for(const path of [...new Set(targets)].sort()){
    const before=previous.sources.find(s=>s.path===path)
    const after=currentHash(path)
    if(!before&&!pending.length)return {error:'no-open-review-items'}
    if(!after)return {error:'version-bound-review-input-required'}
    if(before?.sha256!==after)versions.push({path,sha256:after})
  }
  // A verified UI interaction can still leave a report-scope question. Allow one
  // explicit evidence recheck without forcing an unrelated source edit.
  if(!versions.length && previous.reviewStatus==='incomplete' && pending.length && previous.uiEvidence?.length && !previous.evidenceRecheck)
    return {pending,versions,evidenceRecheck:true}
  return versions.length?{pending:pending.length?pending:['Recheck previously inspected files after changes'],versions}:{error:pending.length?'reviewed-version-unchanged':'no-open-review-items'}
}

// Match the assignment, not a passing reference to a previous review in its context.
export function reviewAssignment({name='',description='',label='',prompt=''}={}){
  if(/^(?:code-?)?(?:review(?:er)?|audit(?:or)?|recheck)(?:-|$|\d)/i.test(name))return true
  const role=/^(?:(?:please|you are|act as|a|an|the|perform|do|independent|read.only|final|code|pr|security)\s+)*(?:review(?:er)?|audit(?:or)?|recheck)\b/i
  const task=/^(?:请|你是|作为|只做|负责|进行|独立|只读|代码|最终|增量|全局|安全|测试|项目|的|\s)*(?:审查|评审|复核|复查|验收|审计|核对\s*PR)/
  const scoped=/^(?:只读|确认|你是|请对|对|第.{1,5}次|阶段收尾|PR\s*#?\d+).{0,48}(?:审查|复核|复查|评审|审计|验收)/i
  return [description,label,prompt].some(text=>{
    const head=String(text).trim().slice(0,160).split('\n',1)[0]
    return role.test(head)||task.test(head)||scoped.test(head)
  })
}

export function reviewDelegation(tool,args,events){
  if(tool!=='send_message')return reviewAssignment(args)
  const target=events.findLast(e=>e.type==='subagent/catalog'&&
    (e.data.childId===args.agent||e.data.name===args.agent))
  return (target&&reviewAssignment(target.data))||reviewAssignment({prompt:args.message})
}

// Scope cleanup to direct reviewers catalogued inside the preceding active Goal.
export function closingReviewers(events,change){
  const ids=new Set()
  let goalId
  for(let i=events.length-1;i>=0;i--){
    const e=events[i]
    if(e.seq>=change.seq)continue
    if(e.type==='goal/change'){
      const old=e.data.goal,next=change.data.goal
      if(old?.phase!=='active'||(goalId&&old.id!==goalId))break
      if(next?.phase==='active'&&next.id===old.id)return []
      goalId=old.id
      continue
    }
    if(e.type==='subagent/catalog'&&e.data.childId&&reviewAssignment(e.data))ids.add(e.data.childId)
  }
  return goalId?[...ids]:[]
}

// A settlement notice wakes an idle parent even after the user cleared the Goal.
export function stoppedReviewWake(session,step,messages){
  if(step!==1||!messages?.length||!messages.every(m=>m.source?.kind==='subagent-settled'&&
    m.source.stopReason==='aborted'&&m.source.senderSessionId))return false
  const events=session.snapshotEvents()
  const change=events.findLast(e=>e.type==='goal/change')
  if(!change||change.data.goal?.phase==='active')return false
  return messages.every(m=>events.some(e=>e.type==='subagent/catalog'&&
    e.data.childId===m.source.senderSessionId&&reviewAssignment(e.data)))
}
