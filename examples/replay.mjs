import { checkQuality } from '../verify.js'
import { cases } from './cases.mjs'

for (const sample of cases) {
  for (const [label, text] of [['初稿', sample.text], ['对照', sample.corrected]]) {
    const report = checkQuality({ text, rules: sample.rules })
    const errors = report.results.filter(r => !r.pass).map(r => '#' + r.index + ' ' + r.reason)
    console.log([sample.name, label, report.status, report.passed + '/' + report.total, ...errors].join('  '))
  }
}
