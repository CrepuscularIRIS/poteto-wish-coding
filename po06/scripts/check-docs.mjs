// Validate links in the current, published guides.
import {existsSync, readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

export function missingLinks(root, guides) {
  const missing = []
  for (const guide of guides) {
    const file = resolve(root, guide)
    const text = readFileSync(file, 'utf8')
    for (const [, target] of text.matchAll(/\[[^\]]*\]\(([^\s)]+)\)/g)) {
      if (/^(https?:|#|mailto:)/.test(target)) continue
      if (!existsSync(resolve(dirname(file), target.split('#')[0]))) missing.push({guide, target})
    }
  }
  return missing
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const missing = missingLinks(root, ['README.md','docs/AUTOPILOT.md','docs/KEYWORDS.md','THIRD_PARTY_NOTICES.md','po06/README.md','po06/META-SUPERVISOR.md'])
  for (const {guide,target} of missing) console.error(guide + ' → ' + target)
  process.exitCode = missing.length ? 1 : 0
}
