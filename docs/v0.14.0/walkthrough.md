# SQL 复现 · 一笔订单为什么算出了 170 元

[总览](README.md) · [SQL 案例](walkthrough.md) · [架构](architecture.md) · [接入](integration.md) · [评测](benchmarks.md) · [English](README.en.md)

这是一道为文档编写的独立示例。用 Python 3 和内置 SQLite 即可执行，整个过程只使用内存数据库。这里手动给出待测查询、反例和修订，便于观察每一步。

## 先写出验收条件

按订单输出净收入，单位为分。订单应出现一次，无退款时保留全部收入。两笔金额相同的订单仍要分别计入。退款表的每一行都是一次有效退款。

| 订单 | 销售额 | 退款 | 期望净收 |
| --- | ---: | ---: | ---: |
| A | 10000 | 1000、2000 | 7000 |
| B | 10000 | 无 | 10000 |

## 运行

把下面的代码保存为 `refunds.py`，运行 `python refunds.py`。也可以把 `python` 替换为 `python3`。

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE orders(id TEXT PRIMARY KEY, amount INTEGER NOT NULL);
CREATE TABLE refunds(order_id TEXT, amount INTEGER NOT NULL);
INSERT INTO orders VALUES ('A', 10000), ('B', 10000);
INSERT INTO refunds VALUES ('A', 1000);
""")

draft = """
SELECT o.id, SUM(o.amount) - COALESCE(SUM(r.amount), 0)
FROM orders AS o LEFT JOIN refunds AS r ON r.order_id = o.id
GROUP BY o.id ORDER BY o.id
"""
fixed = """
WITH totals AS (
  SELECT order_id, SUM(amount) AS refunded
  FROM refunds GROUP BY order_id
)
SELECT o.id, o.amount - COALESCE(t.refunded, 0)
FROM orders AS o LEFT JOIN totals AS t ON t.order_id = o.id
ORDER BY o.id
"""

def run(query):
    return db.execute(query).fetchall()

for query in (draft, fixed):
    assert run(query) == [('A', 9000), ('B', 10000)]

db.execute("INSERT INTO refunds VALUES ('A', 2000)")
print("draft", run(draft))
print("fixed", run(fixed))
assert run(draft) == [('A', 17000), ('B', 10000)]
assert run(fixed) == [('A', 7000), ('B', 10000)]
db.close()
```

```text
draft [('A', 17000), ('B', 10000)]
fixed [('A', 7000), ('B', 10000)]
```

## 定位第一次出错的计算

草稿把订单表直接连接到退款明细表。第二笔退款出现后，同一笔销售额落在两行。草稿计算的是 `10000 + 10000 − 1000 − 2000`。修订只改汇总顺序，先按订单合并退款，再做左连接。这样 B 也保留下来。

假如只能给模型一条反馈，下面这段就够定位差异。

> 订单 A 销售额 10000 分，两笔退款分别为 1000 和 2000 分。当前净额 17000，期望 7000。检查连接后的行数。保留无退款订单，保持原来两列的顺序。

## 在实际工作中复用

1. 一笔退款是基准用例。再加一笔，预期净收只能减少新增退款额。这条关系可以独立于候选 SQL 确认。
2. 补一个没有退款的订单，检查左连接是否意外变成内连接。
3. 修订后同时重跑初始样例和新增用例。若原本正确的 B 消失，仍判失败。

例子未覆盖撤销退款、跨期结算或多币种。要把规则用于真实报表，先确定这些业务口径。若只需核对最终 JSON 的金额和字段，使用 [Lite 数值容差规则](../rules.md) 即可。
