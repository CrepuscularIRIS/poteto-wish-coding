import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {missingLinks} from '../scripts/check-docs.mjs'

test('current guides link to existing files',()=>{
  execFileSync(process.execPath,[fileURLToPath(new URL('../scripts/check-docs.mjs',import.meta.url))])
})
test('reports a removed guide and accepts a local fragment',()=>{
  const root=mkdtempSync(join(tmpdir(),'wish-docs-'))
  try{
    writeFileSync(join(root,'README.md'),'[Missing](old.md) [Here](README.md#help) [Site](https://example.org)')
    assert.deepEqual(missingLinks(root,['README.md']),[{guide:'README.md',target:'old.md'}])
  }finally{rmSync(root,{recursive:true,force:true})}
})
