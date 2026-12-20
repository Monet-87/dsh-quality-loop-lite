// Build a standalone page without a server, package install or external assets.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cases } from './cases.mjs'

const load = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const source = load('../verify.js')
if (/<\/script/i.test(source)) throw Error('Cannot inline this verifier')
const samples = JSON.stringify(cases).replaceAll('<', '\\u003c')
const page = load('./playground.template.html')
  .replace('/*SAMPLES*/', () => samples)
  .replace('/*VERIFIER*/', () => source)

const file = join(mkdtempSync(join(tmpdir(), 'quality-loop-')), 'playground.html')
writeFileSync(file, page, { flag: 'wx' })
console.log(pathToFileURL(file).href)
