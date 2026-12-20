// The CLI, offline playground and regression tests share these inputs.
export const cases = [
  {
    name: '订单对账',
    task: '两笔订单，基准合计 98,000 分，允许相差 1 分。把 totalCents 改成 98001，试试容差边界。',
    text: JSON.stringify({ orders: ['A', 'B'], totalCents: 98050 }, null, 2),
    rules: [
      { type: 'json', exactKeys: ['orders', 'totalCents'] },
      { type: 'list_length', path: ['orders'], equals: 2 },
      { type: 'number_tolerance', path: ['totalCents'], expected: 98000, tolerance: 1 }
    ],
    corrected: JSON.stringify({ orders: ['A', 'B'], totalCents: 98000 }, null, 2)
  },
  {
    name: '回调验收',
    task: '测试回执里要有一笔入账、12,800 分、一条待发消息。试着把 messages 改成字符串 "1"。',
    text: JSON.stringify({ entries: 1, cents: 12800, messages: 0 }, null, 2),
    rules: [
      { type: 'json', exactKeys: ['entries', 'cents', 'messages'] },
      { type: 'number_tolerance', path: ['entries'], expected: 1, tolerance: 0 },
      { type: 'number_tolerance', path: ['cents'], expected: 12800, tolerance: 0 },
      { type: 'number_tolerance', path: ['messages'], expected: 1, tolerance: 0 }
    ],
    corrected: JSON.stringify({ entries: 1, cents: 12800, messages: 1 }, null, 2)
  },
  {
    name: '发布文案',
    task: '标题限一行、20 个码点，须有“限时”，禁用“永久”。在标题后加一个换行，观察行数。',
    text: '旗舰会员限时开放，永久享受专属权益。',
    rules: [
      { type: 'char_count', max: 20 },
      { type: 'line_count', equals: 1 },
      { type: 'contains', values: ['限时'] },
      { type: 'not_contains', values: ['永久'] }
    ],
    corrected: '旗舰会员限时开放，解锁专属权益。'
  }
]
