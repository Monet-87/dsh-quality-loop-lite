# 接入指南 · 从计划到复验

[总览](README.md) · [SQL 案例](walkthrough.md) · [架构](architecture.md) · [接入](integration.md) · [评测](benchmarks.md) · [English](README.en.md)

可以从 [完整版仓库](https://github.com/Monet-87/dsh-quality-loop) 免费获取 DSH v0.14.0 的源码和安装包。下文中的 `runtime.mjs` 随完整版分发。只克隆此仓库时，请使用 [独立 SQL 示例](walkthrough.md) 或 [Lite 快速开始](../../README.md)。

| 入口 | 准备工作 | 如何核对 |
| --- | --- | --- |
| DSH | 宿主识别实际模型并注册 `quality_execute` | 查看工具调用与返回状态，模型可能跳过工具 |
| WorkBuddy | 允许本地脚本运行，经 `scripts/bridge.mjs` 交换 JSON | 查看计划、执行与可能的修订记录 |
| Node.js 22 | 在完整版运行目录导入 `runtime.mjs` | 先跑下面的离线例子，排除模型配置影响 |

## 本地求解冒烟测试

解开 DSH 包后进入 package，或解开 WorkBuddy 包后进入 quality-loop/scripts。在该目录中将以下代码保存为 example.mjs，使用 Node.js 22 执行 `node example.mjs`。此例不调用模型。

```js
import { proof } from './runtime.mjs'

const constraints = {
  domain: [1, 1],
  boolean: [[[1, 2], 1, 1]],
  cost: [3, 1]
}

const plan = await proof({
  action: 'plan',
  task: '二选一，计算可行解总数、最低成本和最优向量。\n约束=' + JSON.stringify(constraints),
  schema: { count: 'number', best: 'number', witness: 'array' },
  bounded: true
})

if (plan.state !== 'dual-checked') throw new Error(plan.state)
console.log(JSON.parse(plan.candidate))
```

两个候选只能选一个。校验器按不同顺序分别计算，得到 `{"count":2,"best":1,"witness":[0,1]}`。这里的 `bounded` 是宿主对条件完整性的明确确认。遗漏了约束时，两种算法可能共同得到错误答案，因此不要在不确定时启用。

## 运行时约定

1. 宿主提供实际型号、任务原文、可信样例和可用预算。先调用 `plan`。权限不足、约束冲突和预算拦截应停止，不应靠追加提示绕过。
2. 若计划已有本地候选且不要求模型消息，直接读取结果和验证范围。否则由宿主按顺序发送 `messages`。
3. 将原答与相同条件交给 `execute`。如果 `retry` 为真，先确认预算，再据失败证据修订一次。只有 `includeDraft` 为真才把倒数第二条作为助手草稿。
4. 如有 `patch`，按原样传回并设置 `revised: true`。修订后重新跑关联检查。仍失败时保留证据，不递归要求重写。

脚本运行时使用 QuickJS 检查纯 JS 与 CommonJS，SQL 检查另需 Python 3 的 SQLite 支持。模型服务由宿主提供。没有合法运行权限或独立校验输入时，应明确说明未覆盖的部分。

## 读懂参数

- `domain: [1, 1]` 表示两个变量都只能取 0 或 1。`boolean` 中的 `[1, 2]` 是从 1 开始的变量编号，后两个 1 表示恰有一项选中。`cost` 给出两项的成本。
- `count` 是所有可行向量数量。`best` 为最低成本，`witness` 给出一个最优解，同分取字典序最小者。无解时三者依次为 `0`、`0`、`[]`，应先看 `count`。
- 有限域最多 16 维，搜索空间最多 65,536 种组合，另有工作量限制。只在已确认没有遗漏条件时才传 `bounded: true`。
- `history` 由宿主维护。`n` 为同类样本数，`native` 与 `assisted` 为 0 至 1 的通过率，`msRatio` 与 `tokenRatio` 表示启用前后的用量比。少于 30 份时不采信该组统计。

## 预算与停机

假定本次上限为 1,800 Token，首答预计 1,200，修订预计 600。把下面的选项交给宿主集成层。

```json
{
  "costLimit": {
    "tokens": { "used": 0, "max": 1800, "first": 1200, "retry": 600 }
  }
}
```

首答实际消耗若为 1,320，宿主应先更新 `used`。此时只剩 480，低于下一次预计用量，停止追加调用。服务端仍需设置实际输出长度与超时。

| 遇到的情况 | 建议处置 |
| --- | --- |
| `budget-stop` | 保留已有证据，说明哪个维度不足 |
| `shape-only` | 补充可独立核对的数据或样例 |
| 样例含业务前提 | 设置 `highRisk: true`，保留必要说明 |
| 第一次修订仍失败 | 返回失败输入与差异，交由调用方决定下一步 |
| 两种遍历结果一致 | 记录 `dual-checked` 及约束版本，仍需核实输入条件 |

[回到架构说明](architecture.md) · [查看评测范围](benchmarks.md)
