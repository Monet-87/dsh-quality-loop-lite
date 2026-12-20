// Generate the README figure from the exact order checks used in the playground.
import { cases } from './cases.mjs'
import { checkQuality } from '../verify.js'

const { text, rules } = cases[0]
const { expected, tolerance } = rules[2]
const points = [-2, -1, 0, 1, 2].map(offset => {
  const amount = expected + offset
  const candidate = JSON.stringify({ ...JSON.parse(text), totalCents: amount })
  const report = checkQuality({ text: candidate, rules })
  if (report.status === 'invalid' || report.results.slice(0, 2).some(r => !r.pass)) {
    throw Error('Expected valid order keys and count')
  }
  return { amount, offset, pass: report.results[2].pass }
})

const labels = points.map(({ amount, offset, pass }, i) => {
  const color = pass ? '#64ebc5' : '#ffb97e'
  const shape = pass
    ? '<circle r="18"/><path d="M-8 0l6 6 11-12"/>'
    : '<rect x="-17" y="-17" width="34" height="34" rx="5"/><path d="M-6-6L6 6M-6 6L6-6"/>'
  return `  <g transform="translate(${110 + i * 195} 145)" fill="${color}">
    <text y="-42" font-size="25" fill="#edf4ff">${amount}</text>
    <g stroke="#101e30" stroke-width="3.5" stroke-linecap="round">${shape}</g>
    <text y="51" font-size="20" font-weight="bold">${pass ? 'PASS' : 'FAIL'}</text>
    <text y="81" font-size="17" fill="#aec3db">${offset > 0 ? '+' : ''}${offset}</text>
  </g>`
})

console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="254" viewBox="0 0 1000 254" role="img" aria-labelledby="title desc">
  <title id="title">totalCents · number_tolerance</title>
  <desc id="desc">${points.map(p => p.amount + ' ' + (p.pass ? 'pass' : 'fail')).join(', ')}</desc>
  <rect width="1000" height="254" rx="18" fill="#0c192b"/>
  <g font-family="Consolas, monospace" text-anchor="middle">
    <text x="38" y="40" text-anchor="start" font-size="20" fill="#a5caff">#03  number_tolerance</text>
    <text x="962" y="40" text-anchor="end" font-size="20" fill="#edf4ff">totalCents = ${expected} ± ${tolerance}</text>
    <path stroke="#304561" d="M38 60H962"/>
    <path stroke="#5c7390" stroke-width="3" d="M56 145H944"/>
    <path stroke="#64ebc5" stroke-width="5" d="M${500 - 195*tolerance} 145h${390*tolerance}"/>
${labels.join('\n')}
  </g>
</svg>`)
