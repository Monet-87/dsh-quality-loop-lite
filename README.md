# 验收助手

**简体中文** · [English](README.en.md)　｜　[安装插件](#安装插件) · [离线试用](#离线试用) · [规则参考](docs/rules.md) · [发行版](https://github.com/Monet-87/dsh-quality-loop-lite/releases/tag/v0.7.0)

> **[Silbao AI Quality Assistant · DSH 完整版已免费开源 →](https://github.com/Monet-87/dsh-quality-loop)**<br>
> 在「插件 → 添加插件」粘贴 `https://github.com/Monet-87/dsh-quality-loop.git#v0.14.1` 即可直接安装，也可刷新原索引。完整版支持本地计算、接口测试与局部纠错。此仓库继续维护 Lite v0.7.0，推荐只启用其中一个版本。WorkBuddy 技能包单独按 10 元/月分发。<br>
> [运行 SQL 案例](https://github.com/Monet-87/dsh-quality-loop/blob/main/docs/walkthrough.md) · [架构与实现](https://github.com/Monet-87/dsh-quality-loop/blob/main/docs/architecture.md) · [模型实测](https://github.com/Monet-87/dsh-quality-loop/blob/main/docs/benchmarks.md)

在 DeepSeek Harness 或 Node.js 中，用同一组规则校验模型输出。验收助手在本地检查 JSON 结构、数值偏差和文本约束，返回**失败的规则编号和原因码**。

![验收助手 · DeepSeek Harness Lite。两笔订单比基准多 50 分，超出 1 分容差。](preview.png)

**图 1　订单对账示意**　样本中两笔订单应收 980.00 元，待验收的合计为 980.50 元。字段和笔数都正确，第 3 条规则返回 `out_of_tolerance`。金额比基准多了 50 分，允许的偏差只有 1 分。

## 复现这笔差额

把下面的代码保存为仓库根目录下的 `example.mjs`，运行 `node example.mjs`。金额用整数分表示，避免小数舍入影响边界判断。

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

保持字段和订单数不变，只改 `totalCents`。[绘图脚本](examples/tolerance.mjs)用这三条规则检查了五个相邻的金额。

![第 3 条规则在 97998 和 98002 分失败，在 97999、98000 和 98001 分通过。](docs/tolerance.svg)

**图 2　金额容差的边界**　上排是合计金额，下排是相对 98,000 分的偏差，单位均为分。97,999 和 98,001 恰好落在允许范围内。偏差达到 2 分时，检查失败。

## 离线试用

需要 Node.js 22。无需安装依赖、启动服务或配置 API 密钥。

```sh
git clone https://github.com/Monet-87/dsh-quality-loop-lite.git
cd dsh-quality-loop-lite
node examples/playground.mjs
```

在浏览器中打开终端打印的 `file://` 地址。试着改一项输入、调小容差，或打开「遇到第一条失败即停止」。页面由当前仓库的 [verify.js](verify.js) 生成，在临时目录中独立运行。切换示例会重置编辑内容。

| 试用场景 | 可以动手改什么 | 观察结果 |
| --- | --- | --- |
| 订单对账 | 把总额改为 98001 分 | 与基准相差 1 分，恰好通过 |
| 支付回调 | 将消息数从数字 0 改为字符串 `"1"` | 金额不变，消息数错误从超差变成类型不符 |
| 发布文案 | 在对照标题末尾加一个换行 | 标题多出一行，触发行数检查 |

<details>
<summary>只用命令行 · 查看三组样本的回放结果</summary>

```sh
node examples/replay.mjs
```

```text
订单对账  初稿  fail  2/3  #3 out_of_tolerance
订单对账  对照  pass  3/3
回调验收  初稿  fail  3/4  #4 out_of_tolerance
回调验收  对照  pass  4/4
发布文案  初稿  fail  3/4  #4 forbidden_present
发布文案  对照  pass  4/4
```

初稿和对照样本都来自 [cases.mjs](examples/cases.mjs)。这组回放演示规则如何工作，不用于估计模型准确率。

</details>

## 安装插件

在 DeepSeek Harness 插件页启用「自定义插件索引」，在「发现」中添加下面的地址。

```text
https://raw.githubusercontent.com/Monet-87/dsh-quality-loop-lite/main/index.json
```

选择「验收助手」，核对包名 `dsh-quality-loop-lite`。v0.7.0 的已发布安装包可能仍显示旧名「硅基工作助手 · 交付检查 Lite」。

在 DeepSeek 主会话中试试这条指令。

> 用 quality_loop_lite_check 检查 {"orders":["A","B"],"totalCents":98050}。只允许 orders 和 totalCents 两个顶层字段，订单数应为 2，总额以 98000 分为准，最多相差 1 分。保留原值，列出失败规则。

识别到明确的约束时，插件会提示模型使用检查工具。实际调用由模型决定。需要每次都检查的流程，可直接调用 `checkQuality`。在插件配置中设 `mode: off` 可停用插件。

## 如何处理结果

| 状态 | 含义 | 下一步 |
| --- | --- | --- |
| `pass` | 所列规则全部满足 | 继续流程，保留基准和来源 |
| `fail` | 候选内容未通过 | 按 `results[].index` 定位规则，读取 `reason` |
| `invalid` | 输入或规则配置有误，未执行检查 | 先修复 `errors` 指出的问题 |

七种规则覆盖顶层 JSON 字段、数组长度、数值容差、字符数、行数、必含和禁用片段。[查看全部参数、限制和原因码 →](docs/rules.md)

## 检查范围

校验器不联网、不保存正文，也不会额外调用模型。宿主如何处理会话取决于你的配置。

金额基准由调用方提供。Lite 不从账本重新汇总金额，也无法从一份 JSON 回执证明仓库只发了一次货。文本匹配按字面执行，不判断事实真伪。

---

独立开发的 DeepSeek Harness 插件　·　[开发与测试](CONTRIBUTING.md)　·　[报告问题](https://github.com/Monet-87/dsh-quality-loop-lite/issues)
