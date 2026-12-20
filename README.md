# 硅基工作助手 · 交付检查 Lite

![本地字段检查示例](preview.png)

**发出去之前，先查一遍。** 一段活动文案多了 12 个字，一份接口返回漏了 next 字段，或一组清单少了两条，都会让一份看似完整的交付被退回。

Quality Loop Lite 为 DeepSeek Harness 主会话提供本地检查工具。把明确的交付要求变成可以逐项复核的规则，再把不符合要求的地方交给模型修改。

## 试试这三句话

- 写一份三行的发货通知，每行一句，总共不超过 60 个字符。发给我之前，请用 quality_loop_lite_check 核对。
- 只返回 JSON 对象，必须且只能包含 title、summary 和 next。输出前检查有没有缺少或多余的字段。
- 核对这份 JSON 的 items 数组是否正好有 5 项，确认 total 与 99.90 相差不超过 0.01。列出不满足的条件。

## 能检查什么

| 规则 | 常见场景 |
| --- | --- |
| 字符数和行数 | 文案限长、提交表单、固定行数 |
| 必备词和禁止词 | 漏写活动时间、出现禁用词 |
| JSON 顶层必需键与精确键 | 接口返回、自动化流程 |
| 指定路径的数组长度和数值容差 | 明细条数、比对已知结果 |

## 安装和验证

在 DSH 插件页启用自定义插件索引，添加本仓库提供的索引地址，选择「硅基工作助手 · 交付检查 Lite」并核对来源后安装。兼容范围见 package.json。可使用 Node.js 22 在源码目录运行 npm test。

**复制这个索引地址**

~~~text
https://raw.githubusercontent.com/Monet-87/dsh-quality-loop-lite/main/index.json
~~~

[下载 v0.7.0 安装包](https://github.com/Monet-87/dsh-quality-loop-lite/releases/tag/v0.7.0) · [反馈问题](https://github.com/Monet-87/dsh-quality-loop-lite/issues)

也可以在源码目录直接调用独立检查器。以下输入会指出缺少 next 字段。

~~~js
import { checkQuality } from './verify.js'
const result = checkQuality({
  text: '{"title":"周报"}',
  rules: [{type:'json', requiredKeys:['title','next']}]
})
console.log(result)
~~~

## 使用边界

检查工具只处理传入的文本和规则，无联网、文件读取或历史记忆功能。模型是否调用工具取决于当前任务和会话路由。插件默认面向 DeepSeek 主会话，可将 mode 设为 off 关闭。宿主仍按自身设置处理会话，模型用量由宿主计费。

通过表示已检查的规则符合要求。数据来源是否可靠、任意事实是否正确、Excel 中的计算口径是否一致，均需要另外验证。本项目为第三方插件。
