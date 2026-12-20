# 规则与报告 / Rule reference

[中文首页](../README.md) · [English](../README.en.md) · [可运行示例](../examples/cases.mjs) · [实现](../verify.js)

## 调用约定

从仓库根目录的 `verify.js` 导入 `checkQuality`。它接收单个对象，返回同步报告。在 DeepSeek Harness 中，`quality_loop_lite_check` 使用相同的输入结构。

```js
import { checkQuality } from './verify.js'

const report = checkQuality({
  text: '{"batches":[{"ids":["001","002"]}]}',
  rules: [{ type: 'list_length', path: ['batches', 0, 'ids'], equals: 2 }],
  stopOnFirstFailure: false
})
console.log(report.status) // pass
```

- `text` 必须是字符串。检查对象时先用 `JSON.stringify` 序列化。验证模型是否只输出了 JSON 时，直接传原文，保留外围的解释和代码围栏。
- `rules` 是非空数组。校验器先检查全部配置。任何一条规则无效，整次返回 `invalid`，已执行数为 0。
- `stopOnFirstFailure` 默认为 `false`。设为 `true` 后，遇到第一条失败就停止执行。请用 `checked` 和 `total` 区分已检查与未检查的规则。

## 七种规则

每行是一个可以放入 `rules` 数组的对象。字段名区分大小写。

| 规则样例 | 判定方式 |
| --- | --- |
| `{"type":"json","exactKeys":["orders","totalCents"]}` | 解析完整 JSON，要求顶层键集合恰好相等。改用 `requiredKeys` 允许额外字段。不传键集合时只检查语法，合法的数组或标量也能通过。 |
| `{"type":"list_length","path":["orders"],"equals":2}` | 沿路径取数组，按元素个数比较。 |
| `{"type":"number_tolerance","path":["totalCents"],"expected":98000,"tolerance":1}` | 目标值必须是有限数字，绝对差值小于或等于非负容差。字符串 `"98000"` 不会自动转换。 |
| `{"type":"char_count","min":1,"max":20}` | 按 Unicode 码点计数。组合字符或多码点表情可能计为多个。 |
| `{"type":"line_count","equals":1}` | CRLF、LF、CR 均为换行。空串为 0 行，末尾换行会新增一行。 |
| `{"type":"contains","values":["限时","会员"]}` | 所有片段都须出现。区分大小写，逐字匹配。 |
| `{"type":"not_contains","values":["永久"]}` | 任一片段出现即失败。没有正则表达式或同义词推断。 |

### 路径和边界

路径为数组，字符串访问对象的自有属性，数字访问从 0 开始的数组位置。省略路径或传 `[]` 表示根节点。`["orders",0,"total"]` 与 `["orders","0","total"]` 含义不同。

计数规则至少给出 `min`、`max`、`equals` 中的一项，均为 0 到 1,000,000 之间的整数，包含边界。多个条件必须兼容。对金额等精确数据，建议先转换为安全整数范围内的最小单位。JavaScript 浮点数会影响小数相减时的边界判断。

### 输入限制

| 对象 | 上限 |
| --- | --- |
| 输入正文 | 65,536 个 UTF-16 代码单元。此处与 `char_count` 的计数单位不同 |
| 规则数 | 64 条 |
| 路径深度 | 16 段 |
| 每个键列表或文字列表 | 32 项，元素不可重复，文字片段不能为空 |
| 单个键或文字片段 | 128 或 512 个 UTF-16 代码单元 |
| 配置错误明细 | 最多 16 条，截断时 `errorsTruncated` 为 `true` |

## 读懂报告

```js
import { checkQuality } from './verify.js'

const r = checkQuality({
  text: '{"messages":0}',
  rules: [{ type: 'number_tolerance', path: ['messages'], expected: 1, tolerance: 0 }]
})
if (r.status === 'invalid') console.log(r.errors)
if (r.status === 'fail') console.log(r.results.filter(x => !x.pass))
if (r.status === 'pass') console.log('全部指定规则通过')
```

| 状态 | 建议处理 |
| --- | --- |
| `pass` | 所列规则全部满足。独立保留基准值来源和其他业务检查。 |
| `fail` | 查看 `results` 里 `pass: false` 的记录。按 `index` 找到规则和目标路径。 |
| `invalid` | 检查 `errors[].code` 和可选的 `rule`、`field`。先修配置，重复生成候选文本无法修复无效配置。 |

规则编号 `index` 和配置错误的 `rule` 从 **1** 开始。片段或键的索引 `missing`、`found`、`missingRequired`、`missingExact` 从 **0** 开始。报告可包含长度、数量和缺失项位置，不回显原文、键名或目标金额。

| 原因码 | 排查方向 |
| --- | --- |
| `not_json` / `root_not_object` | 核对多余说明、Markdown 围栏或顶层类型 |
| `missing_required_keys` / `missing_exact_keys` / `extra_keys` | 对照声明的键列表和额外键数量 |
| `path_missing` / `not_array` / `not_number` | 核对路径段类型和字段类型 |
| `out_of_tolerance` | 复查基准、单位和容差，再决定是否更正 |
| `below_min` / `above_max` / `not_equal` | 用 `actual` 核对字符数、行数或数组长度 |
| `missing_required` / `forbidden_present` | 依照返回的位置检查 `values`，注意大小写 |

## 常见问题

**插件装好后没有执行检查。** 确认处于受支持的 DeepSeek 主会话，插件没有设为 `mode: off`。明确要求调用 `quality_loop_lite_check` 并给出规则。需要每次必检的脚本可直接调用 `checkQuality`。

**输出正确，为什么返回失败？** 文本中包裹 JSON 的代码围栏会让整体解析失败。总额用字符串表示也会触发类型错误。保留原始输出有利于定位上游格式变化。

**能用它证明一笔支付只发货一次吗？** 只能检查提供的记录。数据库是否真实写入、消息是否送达和仓库是否重复出库，需要调用方提供独立证据。
