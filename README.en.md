# Quality Loop Lite · 验收助手

[简体中文](README.md) · **English** · [Rule reference (中文)](docs/rules.md) · [Report an issue](https://github.com/Monet-87/dsh-quality-loop-lite/issues)

> **[Silbao AI Quality Assistant · Full DSH source under Apache-2.0](https://github.com/Monet-87/dsh-quality-loop)**<br>
> Use **Plugins → Add plugin** with `https://github.com/Monet-87/dsh-quality-loop.git#v0.14.1` or refresh the existing index. This repository continues to ship Lite v0.7.0. Enable only one edition at a time. The WorkBuddy skill is distributed separately for CNY 10/month.

Check model output against explicit constraints in DeepSeek Harness or plain JavaScript. The validator runs locally, with no third-party runtime dependencies or additional model calls.

![Two orders passed the shape and count checks. The total exceeded the one-cent tolerance.](preview.png)

**Figure 1 · Order reconciliation (illustrative sample).** Both keys are present and the order count is correct. The reported total exceeds the reference by 50 cents. Rule 3 returns `out_of_tolerance` because the allowed difference is just one cent.

## Try it locally

Clone the repository with Node.js 22 available. No install step or API key is required.

```sh
git clone https://github.com/Monet-87/dsh-quality-loop-lite.git
cd dsh-quality-loop-lite
node examples/replay.mjs
node examples/playground.mjs
```

The first script checks three pairs of samples. The second prints a local file URL. Open it in a browser to edit inputs and rules offline. Each invocation writes one self-contained page in a new temporary directory. The interface is in Chinese and the JSON output uses English reason codes.

## A valid JSON object can still have the wrong total

Save this as `example.mjs` in the repository root and run `node example.mjs`.

```js
import { checkQuality } from './verify.js'

const report = checkQuality({
  text: '{"orders":["A","B"],"totalCents":98050}',
  rules: [
    { type: 'json', exactKeys: ['orders', 'totalCents'] },
    { type: 'list_length', path: ['orders'], equals: 2 },
    { type: 'number_tolerance', path: ['totalCents'], expected: 98000, tolerance: 1 }
  ]
})
console.log(report.status, report.results[2].reason) // fail out_of_tolerance
```

Rule numbers start at 1. JSON path array offsets start at 0. Use integer cents within JavaScript's safe integer range to avoid decimal rounding at tolerance boundaries.

![97998 and 98002 fail. The three amounts from 97999 through 98001 pass.](docs/tolerance.svg)

**Figure 2 · Inclusive tolerance.** The top row shows totals in cents. The bottom row shows the difference from 98,000. Both endpoints pass. The [figure generator](examples/tolerance.mjs) runs the same checks at all five amounts.

| Status | Meaning |
| --- | --- |
| `pass` | All declared rules passed. |
| `fail` | Inspect failed items in `results` by rule number and reason. |
| `invalid` | Fix the configuration in `errors`. No checks ran. |

The four text checks are `char_count`, `line_count`, `contains` and `not_contains`. The [sample inputs](examples/cases.mjs) use all seven rules. See [CONTRIBUTING](CONTRIBUTING.md) for the test commands.

## DeepSeek Harness

Enable custom plugin indexes in the plugin settings. Add this URL and select **Quality Loop Lite** (`dsh-quality-loop-lite`).

```text
https://raw.githubusercontent.com/Monet-87/dsh-quality-loop-lite/main/index.json
```

In a DeepSeek main session, try this request.

> Use quality_loop_lite_check on {"entries":1,"cents":12800,"messages":0}. Expect one entry, 12800 cents and one message. Show the failed rule without rewriting the input.

The host decides whether to call the tool. For a mandatory check, call `checkQuality` in your own workflow. Set `mode` to `off` to disable the plugin.

The verifier does not store input text or make network requests. The host handles conversations under its own settings. A passing result says nothing about the source of the reference value or the real-world events behind a test receipt. This is an independent third-party plugin.
