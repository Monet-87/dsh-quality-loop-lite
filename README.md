# 验收助手

**DeepSeek Harness · Lite**　[安装](#安装) · [下载 v0.7.0](https://github.com/Monet-87/dsh-quality-loop-lite/releases/tag/v0.7.0) · [反馈问题](https://github.com/Monet-87/dsh-quality-loop-lite/issues)

验收助手是 DeepSeek Harness 的本地校验插件。你提供一段文本或 JSON 和一组规则，插件逐条检查，返回规则编号和失败原因。

对账单合计 980.00 元，模型提取了两笔订单，合计写成 980.50 元。字段齐全，订单数也对。按 0.01 元的容差检查，第三条规则会返回 `out_of_tolerance`，指出总额超差。

![订单字段和条数通过，金额超过指定容差](preview.png)

## 安装

在 DeepSeek Harness 的插件页启用自定义插件索引，在「发现」中添加以下地址。

~~~text
https://raw.githubusercontent.com/Monet-87/dsh-quality-loop-lite/main/index.json
~~~

选择「验收助手」，核对包名 `dsh-quality-loop-lite`。已安装的 v0.7.0 可能仍显示旧名「硅基工作助手 · 交付检查 Lite」。

在 DeepSeek 主会话里可以直接试一笔对账。

> 请用 quality_loop_lite_check 检查 {"orders":[{"id":"A"},{"id":"B"}],"total":980.50}。顶层只允许 orders 和 total，必须有两笔订单。总额以 980.00 为准，允许偏差 0.01。请保留原值，列出没通过的规则。

插件在 DeepSeek 主会话中提供工具。识别到明确约束时，它会提示模型检查。是否调用工具由模型决定。要保证每次都检查，可以从自己的程序直接调用下面的函数。

## 在 Node.js 中复现

将示例保存为仓库根目录下的 `example.mjs`，用 Node.js 22 运行 `node example.mjs`。校验器没有第三方运行时依赖。

~~~js
import { checkQuality } from './verify.js'

const rules = [
  { type: 'json', exactKeys: ['orders', 'total'] },
  { type: 'list_length', path: ['orders'], equals: 2 },
  { type: 'number_tolerance', path: ['total'], expected: 980, tolerance: 0.01 }
]

const draft = { orders: [{ id: 'A' }, { id: 'B' }], total: 980.50 }
const report = checkQuality({ text: JSON.stringify(draft), rules })
console.log(JSON.stringify(report.results.filter(item => !item.pass)))
~~~

运行后只打印失败的第三条规则。

~~~json
[{"index":3,"type":"number_tolerance","pass":false,"reason":"out_of_tolerance"}]
~~~

本例只核对 `total` 与给定基准的差值。如果要从明细重新计算合计，需要调用方另行汇总。

## 支持的规则

| 规则 | 检查内容 |
| --- | --- |
| `json` | JSON 能否解析，以及顶层字段是否满足要求 |
| `list_length` | 指定路径的数组长度 |
| `number_tolerance` | 指定路径的数值与基准值之间的绝对偏差 |
| `char_count` | 字符数，按 Unicode 码点计算 |
| `line_count` | 行数 |
| `contains` | 必须出现的字面片段 |
| `not_contains` | 禁止出现的字面片段 |

报告的 `status` 有三种取值。

- `pass` 表示所有指定规则通过。
- `fail` 表示至少有一项未通过，详见 `results`。
- `invalid` 表示输入或规则无效，先检查 `errors`。

## 数据与适用范围

校验器不联网、不保存输入正文，也不会额外请求模型。宿主如何处理会话取决于你的配置。规则只覆盖明确声明的条件，无法判断事实真伪、核实基准来源或替代完整的 JSON Schema 校验。

在插件配置中将 `mode` 设为 `off` 可关闭插件。开发时在仓库根目录运行 `npm test`。本项目为独立开发的第三方插件。

---

**Quality Loop Lite** · Check JSON keys, array lengths, numeric tolerances and text constraints locally in DeepSeek Harness. Each failed check includes a rule number and a reason code. Run `npm test` with Node.js 22 to run the validation tests.
