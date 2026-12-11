import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADVISOR_PARAMETERS, ADVISOR_TIMEOUT_MS, ADVISOR_TIMEOUT_MIN_MS, ADVISOR_TIMEOUT_MAX_MS, resolveAdvisorTimeoutMs, ADVISOR_SYSTEM } from '../lib/advisor.js'
import { ADVISOR_WORKFLOW, withAdvisorWorkflow } from '../lib/advisor-workflow.js'

test('顾问限时：默认 5 分钟；环境变量可调并钳制；报告长度设上限',()=>{
  assert.equal(ADVISOR_TIMEOUT_MS, null, '用户要求默认不设总截止')
  assert.equal(resolveAdvisorTimeoutMs({}), ADVISOR_TIMEOUT_MS, '没设环境变量就用默认')
  assert.equal(resolveAdvisorTimeoutMs({ DSH_PO06_ADVISOR_TIMEOUT_MS: '600000' }), 600000, '合法值原样采纳')
  assert.equal(resolveAdvisorTimeoutMs({ DSH_PO06_ADVISOR_TIMEOUT_MS: '1' }), 1, '显式截止不钳制')
  assert.equal(resolveAdvisorTimeoutMs({ DSH_PO06_ADVISOR_TIMEOUT_MS: '99999999' }), 99999999, '显式截止不钳制')
  assert.equal(resolveAdvisorTimeoutMs({ DSH_PO06_ADVISOR_TIMEOUT_MS: 'abc' }), ADVISOR_TIMEOUT_MS, '非法值回落默认，不静默变 0')
  assert.equal(resolveAdvisorTimeoutMs({ DSH_PO06_ADVISOR_TIMEOUT_MS: '-5' }), ADVISOR_TIMEOUT_MS, '负数也是非法值')
  // 长输出是超时主因之一：提示词里必须有长度纪律，否则放宽限时只是把超时往后推
  // 2026-10-19 用户要求"点到为止"：长度纪律从 6/8 收紧到 findings ≤ 3、checks 只写阶段契约项。
  assert.ok(/正常 CONTINUE 极短/.test(ADVISOR_SYSTEM))
  assert.ok(/结论先行，说人话/.test(ADVISOR_SYSTEM))
  assert.ok(/不要罗列小修小补/.test(ADVISOR_SYSTEM))
})

test('顾问schema不含宿主已确认不支持的maxItems，必填字段和模式保留',()=>{
  // The host renderer was directly checked during diagnosis: maxItems => unknown.
  // Keep this test portable; a standalone node test is not a running DSH host.

  assert.equal(ADVISOR_PARAMETERS.properties.artifacts.maxItems,undefined)
  // 2026-10-20：mode 降为兼容别名（新调用用 entry），必填只剩 question。
  assert.deepEqual(ADVISOR_PARAMETERS.required,['question'])
  // develop_approach 是 2026-10-05 增加的第三个用途（独立解题）；它不计入验收通过，见 advisor.js 的 completionClaimAllowed。
  assert.deepEqual(ADVISOR_PARAMETERS.properties.mode.enum,['diagnose_failure','review_result','develop_approach','improve_result'])
})

test('the direct and PTC paths each contribute one actionable workflow; disabled advice stays silent',async()=>{
 const {WORKFLOW}=await import('../lib/autopilot.js')
 for(const englishMode of [false,true]){
   const policy={injectPacket:true,advisor:true,englishMode}
   const direct=withAdvisorWorkflow('packet',policy,'feedback')
   assert.ok(direct.includes('consult_task'));assert.ok(direct.endsWith('packet\n\nfeedback'))
   assert.ok(!direct.includes('autopilot_signal'))
   if(!englishMode)assert.ok(direct.startsWith(ADVISOR_WORKFLOW))
   assert.equal(withAdvisorWorkflow('packet',policy,'','',WORKFLOW),WORKFLOW+'\n\npacket')
   assert.equal(withAdvisorWorkflow('packet',policy,'old','current',WORKFLOW),WORKFLOW+'\n\ncurrent')
   for(const flags of [{...policy,advisor:false},{injectPacket:false},undefined])
     assert.equal(withAdvisorWorkflow('packet',flags,'feedback','current',WORKFLOW),'packet')
 }
})
