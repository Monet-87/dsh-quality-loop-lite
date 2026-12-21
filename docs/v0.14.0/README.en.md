# Quality Loop · Full edition v0.14.0

[中文](README.md) · [Lite quick start](../../README.en.md) · [SQL walkthrough](walkthrough.md) · [Architecture](architecture.md) · [Integration](integration.md) · [Benchmarks](benchmarks.md) · [CSV](metrics.csv)

**Check the work a model delivers.** A $100 order has two refunds of $10 and $20. A generated query joins the order to both refunds and sums the sale twice. It returns $170 net. The SQL runs, the columns match and every test with just one refund passes.

[Run the SQLite example](walkthrough.md) with Python 3. It uses an in-memory database, adds a second refund and checks that an order without refunds survives the fix. No model or installation is required.

## Using this repository

The root contains the [Lite v0.7.0 implementation](../../README.en.md) for DeepSeek Harness and Node.js. This directory documents the full edition for DSH and WorkBuddy. The [full DSH source](https://github.com/Monet-87/dsh-quality-loop) is available under Apache-2.0. WorkBuddy is distributed separately for CNY 10/month. The measurements below apply to the full edition only.

## Execution model

1. **Plan.** The host supplies the model ID, task, checks and budget. The planner can preserve the original request, ask the model for a short program or solve a fully specified finite problem locally.
2. **Check.** Run the relevant program, query or module examples. An object with the right fields earns a structural check. A stronger claim requires an independent reference or test.
3. **Repair once.** Return a concrete failure and keep unaffected modules when possible. Rerun related checks after the edit. Stop if evidence or budget runs out.

For a bounded problem, two independent searches must agree on the feasible count, objective and selected vector. Both searches depend on the same input constraints. Neither can recover a business rule left out of the request.

## What the held-out results show

![Held-out passes for native, v0.13.0 and v0.14.0 on 80 trials per model.](held-out.svg)

| Model | Native | v0.13.0 | v0.14.0 | Total tokens vs native | Mean time vs native |
| --- | ---: | ---: | ---: | ---: | ---: |
| DeepSeek Flash | 36/80 | 55/80 | 74/80 | −27.59% | +2.15% |
| Kimi K3 | 37/80 | 55/80 | 73/80 | −21.10% | +18.15% |
| Kimi K3.1 Pro | 65/80 | 63/80 | 71/80 | −32.51% | −8.89% |

The study covered 200 synthetic tasks in ten families. We used 160 to tune the strategy, then froze the packages and ran the remaining 40 twice. Identical requests within the same model, task and round shared a response. Codex with GPT-6.3 Astra passed 80/80 in batches under a different inference setup.

**What changes without direct local solving?** Remove 24 trials per model. Flash goes from 30 to 50 passes out of 56, K3 from 31 to 49, and K3.1 Pro from 45 to 47. Mean time rises by 27.83%, 43.64% and 29.14%, respectively. On the 24 held-out coding and SQL trials per model, each model matched its own native pass count. Test the mix your users actually run.

Across all 1,200 paired trials, cases where a correct native answer became incorrect fell from 58 in v0.13.0 to 5 in v0.14.0. Only 45 of 85 repair attempts passed. With a 4,096-token limit, K3.1 Pro passed none of its eight held-out multi-file trials.

[Recompute the totals from the CSV](benchmarks.md) using the Python snippet at the end of the report. The aggregate data supports arithmetic checks. Raw prompts, hidden tests and model responses are private. These measurements cover the extracted runtimes. Desktop invocation rates and long-term learning remain untested.

[Report a reproducible issue](https://github.com/Monet-87/dsh-quality-loop-lite/issues) with a minimal synthetic input, expected result, observed result and version. Omit credentials and customer records.
