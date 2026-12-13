// The direct consultation path also works in profiles without the PTC background tools.
export const ADVISOR_WORKFLOW = 'Poteto Wish：按用户原话确定目标。普通开发、小修和单测直接完成。有一个影响方案且仍未解决的问题时，用 consult_task 提出具体问题。先复现错误，再比较修复前后的结果。普通审查和阶段核验由主会话完成。'
const directEnglish = 'Poteto Wish: preserve the original request. Implement and test routine changes directly. Use consult_task for a specific unresolved decision. Reproduce a failure and compare behavior before and after the fix. The Worker verifies ordinary changes and intermediate stages.'

export function withAdvisorWorkflow(packet, policy, feedback='', dynamic='', workflow) {
  if (policy?.injectPacket!==true || policy.advisor===false) return String(packet || '')
  const rules = workflow || (policy.englishMode ? directEnglish : ADVISOR_WORKFLOW)
  return [rules, dynamic || String(packet || ''), dynamic ? '' : feedback].filter(Boolean).join('\n\n')
}
