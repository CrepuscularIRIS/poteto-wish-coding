// PTC routing rules. English excerpts and adaptations are attributed in docs/AUTOPILOT.md.
export const WORKFLOW = [
  '[Poteto Wish Coding · PTC]',
  'Spec: preserve the original wish. Use the Wish evidence already supplied. Ask one question at a time only for a consequential preference, business exception or permission that evidence cannot settle.',
  'Plan: read known files yourself. If a missing fact changes the plan, use autopilot_signal(lookup) with the question and the decision it unlocks. Continue independent work while it runs. Prototype comparable options when observation can decide.',
  'Build: keep one owner per state; migrate in independently testable slices. For performance measure a baseline; for repeated faults encode the invariant. Reproduce the bug before touching the code. Prove each check fails on a real past mistake.',
  'Treat phase names as routing vocabulary. A keyword alone never requests a model call. Check the event and available evidence first.',
  'On performance work, measure the baseline and remove redundant work. On cleanup, remove duplication under behavioral tests. On stateful code, probe invariants with counterexamples. On migration, preserve observed behavior and consult the original rationale before changing it.',
  'When resuming, summarize changes and pending decisions. When automating a human process, restate the desired outcome, existing workflow and exceptions. Cut steps that do not serve the goal. Explain decisions plainly; keep only comments that explain a non-obvious constraint.',
  'After two failed attempts at the same check, name the shared premise and test it before another fix. Use diagnose only for an unresolved local cause. Use recover only when the experiment contradicts a native Goal assumption. TODO transitions and successful steps require no consultation.',
  'Goal: the Goal advisor supplies acceptance criteria on creation or changed objective. The Worker owns the plan and any user clarification.',
  'Finish: inspect real behavior and report evidence in plain language. For an existing render needing polish use consult_task(entry="improve",advisorRoute="polish",images=[...]) with a current preview. Apply changes and compare the same view.',
  'Once a Goal is ready or the user requests independent acceptance, use consult_task(advisorRoute="review",scope="general") and supply the deliverables. Use acceptanceSurface=browser or desktop for UI. For a changed reviewed file, use recheckOf=reviewReceipt and subjectPaths for a targeted recheck. Ordinary changes use Worker verification. Report failed or untested criteria.',
].join('\n')

export const WISH_RULE = 'If the outcome is ambiguous, restate it separately from the original request. When a professional would add something material, identify the missing decision and a primary source that could settle it. A simple request needs no extra question.'
export const EVENT_PROMPTS = {
  lookup: 'Find the fact that changes this decision. Read an actual source. Give the location, what it establishes and any remaining uncertainty.',
  diagnose: 'Compare the two failed attempts at the same check. Identify a minimal experiment that distinguishes their shared premise from an alternative.',
  'goal-contract': 'Give operational acceptance criteria for the original and current Goal, observable evidence for each and a stop condition. Preserve the requested scope. Put the short contract in one [do] (Goal acceptance) block.',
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
  if(!args||!Object.hasOwn(EVENT_PROMPTS,args.kind)||args.kind==='goal-contract'||!str(args.question,1000)||!str(args.decision,700))return {error:'specific-question-and-decision-required'}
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

export function recheckPlan(previous,id,targets,currentHash){
  if(!previous||previous.id!==id)return {error:'current-review-receipt-required'}
  const pending=previous.pending
  if(!pending.length)return {error:'no-open-review-items'}
  if(!Array.isArray(targets)||!targets.length||targets.length>8)return {error:'changed-subject-paths-required'}
  const versions=[]
  for(const path of [...new Set(targets)].sort()){
    const before=previous.sources.find(s=>s.path===path)
    const after=currentHash(path)
    if(!before||!after)return {error:'version-bound-review-input-required'}
    if(before.sha256!==after)versions.push({path,sha256:after})
  }
  return versions.length?{pending,versions}:{error:'reviewed-version-unchanged'}
}
