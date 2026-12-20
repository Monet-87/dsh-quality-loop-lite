import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { cases } from '../examples/cases.mjs'
import { checkQuality } from '../verify.js'

const check = (sample, text) => checkQuality({ text, rules: sample.rules })
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const run = file => execFileSync(process.execPath, [
  fileURLToPath(new URL('../examples/' + file, import.meta.url))
], { encoding: 'utf8' }).replaceAll('\r\n', '\n')

test('three examples cover seven rule types and reproduce the documented failures', () => {
  const expected = [[3, 'out_of_tolerance'], [4, 'out_of_tolerance'], [4, 'forbidden_present']]
  assert.equal(cases.length, expected.length)
  assert.equal(new Set(cases.flatMap(c => c.rules.map(rule => rule.type))).size, 7)
  cases.forEach((sample, i) => {
    const draft = check(sample, sample.text)
    assert.equal(draft.status, 'fail')
    assert.deepEqual(draft.results.filter(r => !r.pass).map(r => [r.index, r.reason]), [expected[i]])
    assert.equal(check(sample, sample.corrected).status, 'pass')
  })
})

test('playground exercises produce the described outcomes', () => {
  const [order, receipt, title] = cases
  for (const amount of [97998, 97999, 98000, 98001, 98002]) {
    assert.equal(check(order, order.text.replace('98050', String(amount))).ok, Math.abs(amount - 98000) <= 1)
  }
  const changed = JSON.stringify({ ...JSON.parse(receipt.text), messages: '1' })
  assert.equal(check(receipt, changed).results[3].reason, 'not_number')
  const line = check(title, title.corrected + '\n').results[1]
  assert.equal(line.type, 'line_count')
  assert.equal(line.pass, false)
  assert.equal(line.actual, 2)
})

test('README replay and figure stay in sync with the verifier', () => {
  assert.ok(read('README.md').includes(run('replay.mjs')))
  assert.equal(read('docs/tolerance.svg').trim(), run('tolerance.mjs').trim())
})
