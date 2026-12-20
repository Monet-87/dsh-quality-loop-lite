# Quality Loop Lite · 硅基工作助手

**把 Agent 的交付要求写成可执行的验收规则。**

一个模型生成订单，另一个系统据此对账。即使双方都能解析相同的 JSON，错误的金额也可能顺利进入下一步。Quality Loop Lite 在两者之间提供一个本地校验器，让工作流知道**哪条约束失败了，下一步该检查什么**。

![验收示例。结构与条数通过，金额超出指定容差。](preview.png)

[安装索引](https://raw.githubusercontent.com/Monet-87/dsh-quality-loop-lite/main/index.json) · [下载 v0.7.0](https://github.com/Monet-87/dsh-quality-loop-lite/releases/tag/v0.7.0) · [反馈问题](https://github.com/Monet-87/dsh-quality-loop-lite/issues)

## 一条失败记录，三种处理路径

假设对账系统给出的基准金额为 980.00，允许偏差 0.01。模型返回两笔订单，合计 980.50。字段和条数正确，第三条规则会指出数值偏差超限。

~~~js
import { checkQuality } from './verify.js'

const rules = [
  { type: 'json', exactKeys: ['orders', 'total'] },
  { type: 'list_length', path: ['orders'], equals: 2 },
  { type: 'number_tolerance', path: ['total'], expected: 980, tolerance: 0.01 }
]

const draft = { orders: [{ id: 'A' }, { id: 'B' }], total: 980.50 }
const report = checkQuality({ text: JSON.stringify(draft), rules })
console.log(report.results.filter(item => !item.pass))
~~~

~~~json
[{"index":3,"type":"number_tolerance","pass":false,"reason":"out_of_tolerance"}]
~~~

这条记录足够让调用方选择处理路径。缺字段时请模型补全，金额超差时回查基准，规则自身无效时交给维护者修正。调用方可以按业务风险决定哪些分支允许自动重试。

## 为什么采用确定性校验

- **模型可以换，验收规则可以复用。** 对同一份文本和同一组规则，校验器给出一致的判定。可以把失败样本保留下来，在切换模型或修改提示词后回放。
- **规则与错误一一对应。** 返回规则序号、类型和原因码，区分通过、约束未满足和输入无效。只要业务方声明了规则，调用方就能据此安排后续处理。
- **校验过程不再调用模型。** 本地 JavaScript 模块无第三方运行时依赖，不读取项目文件，不联网，不保存候选正文。宿主的模型请求仍按其自身配置处理和计费。

| 校验对象 | 可执行规则 | 典型用途 |
|---|---|---|
| JSON 对象 | 必需键、精确键集合 | 发现接口字段遗漏或漂移 |
| 数组与数值 | 按路径检查条数、绝对容差 | 复核批量提取结果和外部基准 |
| 文本 | Unicode 码点数、行数、包含与排除 | 验收受长度和措辞约束的输出 |

## 同一套校验器，也能检验品牌文案

当一个品牌同时运营多个渠道，换模型、改提示词、换写手，都可能让同一条规范在不同批次里失效。把明确的发布条件写成可复用的规则，每一版文案都可以接受同一套检查。

> 活动标题最多 20 个字符，必须含「限时」，不能出现「永久」。请核对“旗舰会员限时开放，永久享受专属权益。”

初稿共 18 个字符，长度和必备词均通过。第三条规则返回 forbidden_present，命中「永久」。将标题改为“旗舰会员限时开放，解锁专属权益。”后，三项检查全部通过。

规则检查只判断已声明的文字条件，不承担广告合规审查。

## 在 DeepSeek Harness 中接入

在插件页启用「自定义插件索引」，把下列地址加入「发现」，核对来源后选择「硅基工作助手 · 交付检查 Lite」。

~~~text
https://raw.githubusercontent.com/Monet-87/dsh-quality-loop-lite/main/index.json
~~~

在 DeepSeek 主会话中可以直接提出验收要求。

> 请用 quality_loop_lite_check 校验订单 JSON。顶层只允许 orders 和 total，订单恰好两笔，总额与对账基准 980.00 的偏差最多 0.01。若超差，保留原值，列出失败规则。

插件会在识别到明确约束时提示模型使用工具。是否调用由当前会话决定。需要固定执行的自动化流程可以像上例一样直接调用 checkQuality，在源码目录用 Node.js 22 运行 npm test 验证。

## 验证边界

调用方提供规则和基准值。数值通过只表示与给定基准相符。Lite 不核验基准数据的来源，也不做完整 JSON Schema 或自由文本事实审查。插件面向 DeepSeek 主会话，可将 mode 设为 off 关闭。本项目为独立开发的第三方插件。

---

**Quality Loop Lite** brings deterministic checks to DeepSeek Harness. Define explicit constraints once, replay them across model versions and use structured failure codes to decide when to revise, retry or request a review.
