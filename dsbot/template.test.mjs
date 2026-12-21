import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {compile} from './team.mjs'
import {routes} from './direct-keys.mjs'

const read = file => readFileSync(new URL('../'+file, import.meta.url),'utf8')

test('example routes agree with the native roles and optional adapter', () => {
  const yaml = read('examples/cordis.patch.example.yml')
  const {templates} = compile()
  assert.deepEqual(new Set(Object.values(templates).map(t => t.model)),
    new Set(Object.entries(routes).map(([name,[,id]])=>name+'/'+id)))
  for (const [name,[url,id]] of Object.entries(routes)) {
    const block = yaml.split('      '+name+':\n')[1]?.split(/\n(?:      team-|\- id:)/)[0]
    assert.ok(block?.includes('apiKeyEnv: '+name.toUpperCase().replaceAll('-','_')+'_API_KEY\n'))
    assert.ok(block.includes('baseURL: '+url+'\n'))
    assert.ok(block.includes('- id: '+id+'\n'))
    assert.ok(block.includes('input: '+(name==='team-ds'?'[text]':'[text, image]')))
  }
  assert.match(yaml,/selectedDefault: ptc/)
})

test('template files work without a separate plugin checkout', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.dsh,undefined)
  for (const doc of ['README.md','dsbot/README.md','THIRD_PARTY_NOTICES.md']) {
    const base = new URL('../'+doc,import.meta.url)
    for (const [,file] of read(doc).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (!file.startsWith('https:')) assert.ok(readFileSync(new URL(file,base)).length,file)
    }
  }
})
