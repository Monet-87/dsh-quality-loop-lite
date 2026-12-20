# 复现问题与贡献

[验收助手](README.md) · [规则参考](docs/rules.md) · [English README](README.en.md)

## 本地检查

在仓库根目录用 Node.js 22 执行，无需安装依赖或提供密钥。

```sh
npm test
node examples/replay.mjs
node examples/playground.mjs
```

第一条命令运行单元测试。第二条命令回放六份样本。第三条生成独立 HTML 文件，在浏览器打开终端打印的地址即可。离线演示使用当前工作树的 `verify.js`，修改校验器后需重新生成。

| 文件 | 用途 |
| --- | --- |
| [verify.js](verify.js) | 输入检查、规则判定、报告结构和工具定义 |
| [index.js](index.js) | DeepSeek 主会话的工具注册、提示与释放 |
| [examples/cases.mjs](examples/cases.mjs) | 命令行、演示页和回归测试复用的合成样本 |
| [test](test/) | 校验器、插件生命周期和示例测试 |

## 复现图 2

运行 `node examples/tolerance.mjs` 可在终端查看 SVG 源码。修改订单样本时，同步检查两种语言的图注。测试会比较生成结果和 [docs/tolerance.svg](docs/tolerance.svg)。

## 报告问题

请在 [Issues](https://github.com/Monet-87/dsh-quality-loop-lite/issues) 附上最小可复现输入、规则、预期结果和实际结果。区分直接调用与 DSH 会话，补充 Node.js 或宿主版本。用虚构数据替代客户信息，避免上传原始账单、访问令牌、会话导出或私有配置。

## 修改规则

为新增或变更的规则提供一个通过样本、一个失败样本、等于阈值的边界样本及一份无效配置。保持规则编号和原因码的含义稳定。修改报告字段时，请检查是否会把候选正文或私有值带入报告。

请把测试结果和对既有行为的影响写入变更说明。保持校验器独立，避免引入隐式联网、后台存储和额外模型调用。

## English

Run the three commands above with Node.js 22. For bug reports, provide synthetic input, rules, expected and actual results, the execution mode and runtime version. Keep real invoices, credentials and private logs out of public issues. Cover passing, failing, boundary and invalid inputs when changing a rule.
