import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as verifyModule from '../verify.js';
import {
  QUALITY_CHECK_TOOL_NAME,
  QUALITY_LIMITS,
  checkQuality,
  createQualityCheckTool,
  qualityCheckTool,
  registerCheck,
  verify,
} from '../verify.js';

const tool = createQualityCheckTool();

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function assertMatchesSchema(value, schema, at = '$') {
  if (schema.enum !== undefined) {
    assert.ok(schema.enum.includes(value), `${at}: ${JSON.stringify(value)} not in enum`);
  }
  const type = schema.type;
  if (type === 'object') {
    assert.ok(typeof value === 'object' && value !== null && !Array.isArray(value), `${at}: expected object`);
    for (const key of schema.required ?? []) {
      assert.ok(hasOwn(value, key), `${at}.${key}: missing required property`);
    }
    for (const [key, item] of Object.entries(value)) {
      assert.ok(hasOwn(schema.properties ?? {}, key), `${at}.${key}: additional property not allowed`);
      assertMatchesSchema(item, schema.properties[key], `${at}.${key}`);
    }
  } else if (type === 'array') {
    assert.ok(Array.isArray(value), `${at}: expected array`);
    if (schema.items !== undefined) {
      value.forEach((item, index) => assertMatchesSchema(item, schema.items, `${at}[${index}]`));
    }
  } else if (type === 'string') {
    assert.equal(typeof value, 'string', `${at}: expected string`);
  } else if (type === 'boolean') {
    assert.equal(typeof value, 'boolean', `${at}: expected boolean`);
  } else if (type === 'integer') {
    assert.ok(Number.isInteger(value), `${at}: expected integer`);
  } else if (type === 'number') {
    assert.ok(typeof value === 'number' && Number.isFinite(value), `${at}: expected finite number`);
  } else if (type === 'null') {
    assert.equal(value, null, `${at}: expected null`);
  }
}

function assertReport(report) {
  assertMatchesSchema(report, tool.output.schema);
  assert.equal(report.scope, 'objective_constraints_only');
  assert.equal(report.ok, report.status === 'pass');
  assert.equal(report.results.length, report.checked);
  assert.equal(report.passed + report.failed, report.checked);
  report.results.forEach((result, offset) => {
    assert.equal(result.index, offset + 1);
    assert.equal(typeof result.pass, 'boolean');
    assert.equal(result.pass, result.reason === undefined);
  });
  if (report.status === 'pass') {
    assert.ok(report.total > 0);
    assert.equal(report.checked, report.total);
    assert.equal(report.failed, 0);
    assert.equal(report.hints.length, 0);
    assert.equal(report.errors.length, 0);
  } else if (report.status === 'fail') {
    assert.ok(report.failed > 0);
    assert.equal(report.passed + report.failed, report.checked);
    assert.equal(report.hints.length, report.failed);
    assert.equal(report.errors.length, 0);
  } else {
    assert.equal(report.status, 'invalid');
    assert.equal(report.checked, 0);
    assert.equal(report.passed, 0);
    assert.equal(report.failed, 0);
    assert.equal(report.results.length, 0);
    assert.ok(report.errors.length > 0);
    assert.equal(report.hints.length, 1);
  }
  return report;
}

function expectInvalid(input, code, extra = {}) {
  const report = assertReport(checkQuality(input));
  assert.equal(report.status, 'invalid');
  assert.equal(report.ok, false);
  const matched = report.errors.some(
    (error) =>
      error.code === code &&
      (extra.rule === undefined || error.rule === extra.rule) &&
      (extra.field === undefined || error.field === extra.field),
  );
  assert.ok(matched, `expected error ${code} ${JSON.stringify(extra)}, got ${JSON.stringify(report.errors)}`);
  return report;
}

function invalidRule(rule, code, extra = {}) {
  return expectInvalid({ text: 'abc', rules: [{ type: 'char_count', equals: 3 }, rule] }, code, {
    rule: 2,
    ...extra,
  });
}

test('exports and ToolDefinition are complete and stateless', async () => {
  assert.equal(QUALITY_CHECK_TOOL_NAME, 'quality_check');
  assert.equal(qualityCheckTool.name, 'quality_check');
  assert.equal(verify, checkQuality);
  assert.notEqual(tool, qualityCheckTool);
  assert.notEqual(tool.parameters, qualityCheckTool.parameters);
  assert.equal(typeof tool.execute, 'function');
  assert.equal(typeof tool.output.render, 'function');
  assert.equal(tool.name, 'quality_check');
  assert.ok(tool.description.length > 100);
  assert.ok(tool.description.includes('never candidate text'));
  assert.equal(tool.parameters.type, 'object');
  assert.deepEqual(tool.parameters.required, ['text', 'rules']);
  assert.equal(tool.parameters.additionalProperties, false);
  assert.equal(tool.parameters.properties.rules.items.oneOf.length, 7);
  assert.deepEqual(
    tool.parameters.properties.rules.items.oneOf.map((branch) => branch.properties.type.enum[0]),
    ['char_count', 'line_count', 'contains', 'not_contains', 'json', 'list_length', 'number_tolerance'],
  );
  assert.equal(tool.output.schema.type, 'object');
  assert.equal(tool.output.schema.additionalProperties, false);
  assert.deepEqual(tool.output.schema.required, [
    'status',
    'ok',
    'scope',
    'checked',
    'total',
    'passed',
    'failed',
    'results',
    'errors',
    'hints',
  ]);
  assert.equal(tool.isConcurrencySafe(), true);
  assert.deepEqual(Object.keys(verifyModule).sort(), [
    'QUALITY_CHECK_TOOL_NAME',
    'QUALITY_LIMITS',
    'checkQuality',
    'createQualityCheckTool',
    'qualityCheckTool',
    'registerCheck',
    'verify',
  ]);

  const explodingExec = new Proxy(
    {},
    {
      get() {
        throw new Error('execute must not read its exec context');
      },
    },
  );
  const report = await tool.execute(
    { text: 'abc', rules: [{ type: 'char_count', equals: 3 }] },
    explodingExec,
  );
  assertReport(report);
  assert.equal(report.status, 'pass');
  const blocks = tool.output.render({ text: 'ARG_SECRET_MUST_NOT_RENDER' }, report);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'text');
  assert.deepEqual(JSON.parse(blocks[0].text), report);
  assert.ok(!blocks[0].text.includes('ARG_SECRET_MUST_NOT_RENDER'));
});

test('registerCheck targets only the specified agent and returns an idempotent disposer', () => {
  const agentRegistrations = [];
  let fallbackRegistrations = 0;
  const otherAgent = {
    ctx: {
      tools: {
        register() {
          throw new Error('wrong agent tools were touched');
        },
      },
    },
  };
  const agent = {
    ctx: {
      tools: {
        register(definition) {
          agentRegistrations.push(definition);
          return () => agentRegistrations.push('disposed');
        },
      },
    },
  };
  const fallback = {
    tools: {
      register() {
        fallbackRegistrations += 1;
        return () => {};
      },
    },
  };

  const dispose = registerCheck(fallback, agent);
  assert.equal(agentRegistrations.length, 1);
  assert.equal(agentRegistrations[0].name, 'quality_check');
  assert.equal(typeof agentRegistrations[0].execute, 'function');
  assert.equal(fallbackRegistrations, 0);
  assert.equal(otherAgent.ctx.tools.register === undefined, false);

  dispose();
  dispose();
  dispose();
  assert.deepEqual(agentRegistrations.slice(1), ['disposed']);

  let fallbackTool;
  let fallbackDisposeCalls = 0;
  const fallbackOnly = {
    tools: {
      register(definition) {
        fallbackTool = definition;
        return () => {
          fallbackDisposeCalls += 1;
        };
      },
    },
  };
  const disposeFallback = registerCheck(fallbackOnly, undefined);
  assert.equal(fallbackTool.name, 'quality_check');
  disposeFallback();
  disposeFallback();
  assert.equal(fallbackDisposeCalls, 1);

  assert.throws(() => registerCheck(undefined, undefined), TypeError);
  assert.throws(() => registerCheck({}, {}), TypeError);
});

test('char_count uses Unicode code points and supports min, max, and equals', () => {
  const text = '你好😀';
  let report = assertReport(checkQuality({ text, rules: [{ type: 'char_count', equals: 3 }] }));
  assert.equal(report.status, 'pass');
  assert.equal(report.results[0].actual, 3);

  report = assertReport(checkQuality({ text, rules: [{ type: 'char_count', equals: 4 }] }));
  assert.equal(report.status, 'fail');
  assert.equal(report.results[0].reason, 'not_equal');
  assert.equal(report.results[0].actual, 3);
  assert.ok(report.hints[0].includes('补足 1 个字符'));

  report = assertReport(checkQuality({ text, rules: [{ type: 'char_count', min: 4 }] }));
  assert.equal(report.results[0].reason, 'below_min');
  assert.ok(report.hints[0].includes('补足 1 个字符'));

  report = assertReport(checkQuality({ text, rules: [{ type: 'char_count', max: 2 }] }));
  assert.equal(report.results[0].reason, 'above_max');
  assert.ok(report.hints[0].includes('删减至少 1 个字符'));

  report = assertReport(checkQuality({ text, rules: [{ type: 'char_count', min: 3, max: 5, equals: 3 }] }));
  assert.equal(report.status, 'pass');

  report = assertReport(checkQuality({ text: 'a\n', rules: [{ type: 'char_count', equals: 2 }] }));
  assert.equal(report.status, 'pass');
  report = assertReport(checkQuality({ text: '', rules: [{ type: 'char_count', equals: 0 }] }));
  assert.equal(report.status, 'pass');
  assert.equal(report.results[0].actual, 0);
});

test('line_count handles CRLF, CR, LF, trailing breaks, and empty text', () => {
  const cases = [
    ['', 0],
    ['a', 1],
    ['a\n', 2],
    ['a\nb', 2],
    ['a\r\nb\r\n', 3],
    ['a\rb', 2],
    ['\n\n', 3],
    ['a\u2028b', 1],
  ];
  for (const [text, lines] of cases) {
    const report = assertReport(checkQuality({ text, rules: [{ type: 'line_count', equals: lines }] }));
    assert.equal(report.status, 'pass', JSON.stringify(text));
    assert.equal(report.results[0].actual, lines);
  }

  let report = assertReport(checkQuality({ text: 'a\nb', rules: [{ type: 'line_count', min: 3 }] }));
  assert.equal(report.results[0].reason, 'below_min');
  assert.ok(report.hints[0].includes('补足 1 行'));

  report = assertReport(checkQuality({ text: 'a\nb', rules: [{ type: 'line_count', max: 1 }] }));
  assert.equal(report.results[0].reason, 'above_max');
  assert.ok(report.hints[0].includes('删减至少 1 行'));

  report = assertReport(checkQuality({ text: 'a\nb', rules: [{ type: 'line_count', equals: 3 }] }));
  assert.equal(report.results[0].reason, 'not_equal');
  assert.ok(report.hints[0].includes('补足 1 行'));

  report = assertReport(checkQuality({ text: 'a\nb\nc', rules: [{ type: 'line_count', equals: 2 }] }));
  assert.ok(report.hints[0].includes('删减 1 行'));
});

test('contains and not_contains use literal, case-sensitive substring checks', () => {
  let report = assertReport(
    checkQuality({
      text: 'Alpha beta',
      rules: [
        { type: 'contains', values: ['Alpha', 'pha'] },
        { type: 'not_contains', values: ['gamma'] },
      ],
    }),
  );
  assert.equal(report.status, 'pass');

  report = assertReport(
    checkQuality({ text: 'Alpha beta', rules: [{ type: 'contains', values: ['Alpha', 'gamma', 'beta', 'delta'] }] }),
  );
  assert.equal(report.status, 'fail');
  assert.equal(report.results[0].reason, 'missing_required');
  assert.deepEqual(report.results[0].missing, [1, 3]);
  assert.ok(report.hints[0].includes('仍缺少 2 个片段'));

  report = assertReport(
    checkQuality({ text: 'Alpha beta', rules: [{ type: 'not_contains', values: ['gamma', 'beta'] }] }),
  );
  assert.equal(report.status, 'fail');
  assert.equal(report.results[0].reason, 'forbidden_present');
  assert.deepEqual(report.results[0].found, [1]);
  assert.ok(report.hints[0].includes('仍有 1 个禁用片段'));

  report = assertReport(checkQuality({ text: 'alpha beta', rules: [{ type: 'contains', values: ['Alpha'] }] }));
  assert.equal(report.status, 'fail');
  assert.deepEqual(report.results[0].missing, [0]);

  report = assertReport(
    checkQuality({ text: 'a.b axb [x](y) (?:a+)', rules: [{ type: 'contains', values: ['a.b', '[x]', '(?:a+)'] }] }),
  );
  assert.equal(report.status, 'pass');
  report = assertReport(checkQuality({ text: 'a.b axb', rules: [{ type: 'contains', values: ['a.*'] }] }));
  assert.equal(report.status, 'fail');
  report = assertReport(checkQuality({ text: 'axb', rules: [{ type: 'contains', values: ['a.b'] }] }));
  assert.equal(report.status, 'fail');
  report = assertReport(checkQuality({ text: 'e\u0301', rules: [{ type: 'contains', values: ['é'] }] }));
  assert.equal(report.status, 'fail');

  const all = Array.from({ length: 32 }, (_, index) => `v${index}`);
  report = assertReport(checkQuality({ text: all.join(' '), rules: [{ type: 'contains', values: all }] }));
  assert.equal(report.status, 'pass');
  const wide = 'a'.repeat(512);
  report = assertReport(checkQuality({ text: wide, rules: [{ type: 'contains', values: [wide] }] }));
  assert.equal(report.status, 'pass');
});

test('json checks whole-text pure JSON, required keys, and exact key sets', () => {
  let report = assertReport(
    checkQuality({
      text: '{"a":1,"b":[1,2]}',
      rules: [{ type: 'json', requiredKeys: ['a'], exactKeys: ['a', 'b'] }],
    }),
  );
  assert.equal(report.status, 'pass');

  for (const text of ['42', '[]', '"x"', 'null', 'true', ' {"a":1}\n']) {
    report = assertReport(checkQuality({ text, rules: [{ type: 'json' }] }));
    assert.equal(report.status, 'pass', text);
  }

  for (const text of ['```json\n{"a":1}\n```', '{"a":1} trailing', '{"a":1,}', "{'a':1}", 'NaN', '{\n//x\n"a":1}']) {
    report = assertReport(checkQuality({ text, rules: [{ type: 'json' }] }));
    assert.equal(report.status, 'fail', text);
    assert.equal(report.results[0].reason, 'not_json');
  }

  report = assertReport(
    checkQuality({ text: '{"a":1}', rules: [{ type: 'json', requiredKeys: ['a', 'c', 'd'] }] }),
  );
  assert.equal(report.results[0].reason, 'missing_required_keys');
  assert.deepEqual(report.results[0].missingRequired, [1, 2]);
  assert.ok(report.hints[0].includes('缺少 2 个必需键'));

  report = assertReport(
    checkQuality({ text: '{"a":1,"b":2}', rules: [{ type: 'json', exactKeys: ['a', 'c'] }] }),
  );
  assert.equal(report.results[0].reason, 'missing_exact_keys');
  assert.deepEqual(report.results[0].missingExact, [1]);
  assert.equal(report.results[0].extraKeys, 1);
  assert.ok(report.hints[0].includes('缺少 1 个精确键集合中的键'));
  assert.ok(report.hints[0].includes('多出 1 个键'));

  report = assertReport(
    checkQuality({ text: '{"a":1,"b":2,"c":3}', rules: [{ type: 'json', exactKeys: ['a', 'b'] }] }),
  );
  assert.equal(report.results[0].reason, 'extra_keys');
  assert.equal(report.results[0].extraKeys, 1);
  assert.equal(report.results[0].missingExact, undefined);
  assert.ok(report.hints[0].includes('多出 1 个键'));

  report = assertReport(
    checkQuality({ text: '{"a":1,"b":2}', rules: [{ type: 'json', requiredKeys: ['a', 'b'], exactKeys: ['a', 'b'] }] }),
  );
  assert.equal(report.status, 'pass');

  report = assertReport(
    checkQuality({ text: '[1,2]', rules: [{ type: 'json', requiredKeys: ['a'] }] }),
  );
  assert.equal(report.results[0].reason, 'root_not_object');
  assert.ok(report.hints[0].includes('顶层必须是 JSON 对象'));

  report = assertReport(
    checkQuality({ text: '{"":1}', rules: [{ type: 'json', requiredKeys: [''] }] }),
  );
  assert.equal(report.status, 'pass');

  report = assertReport(
    checkQuality({ text: '{"a":1,"b":2}', rules: [{ type: 'json', requiredKeys: ['a', 'x'] }] }),
  );
  assert.equal(report.results[0].reason, 'missing_required_keys');
  assert.deepEqual(report.results[0].missingRequired, [1]);
});

test('list_length checks root and nested JSON arrays through typed paths', () => {
  let report = assertReport(
    checkQuality({ text: '[1,2,3]', rules: [{ type: 'list_length', min: 3, max: 3 }] }),
  );
  assert.equal(report.status, 'pass');
  assert.equal(report.results[0].actual, 3);

  report = assertReport(checkQuality({ text: '[1,2,3]', rules: [{ type: 'list_length', equals: 2 }] }));
  assert.equal(report.results[0].reason, 'not_equal');
  assert.ok(report.hints[0].includes('需要恰好 2 项'));
  assert.ok(report.hints[0].includes('删减 1 项'));

  report = assertReport(checkQuality({ text: '[1,2,3]', rules: [{ type: 'list_length', min: 4 }] }));
  assert.equal(report.results[0].reason, 'below_min');
  assert.ok(report.hints[0].includes('补足 1 项'));
  report = assertReport(checkQuality({ text: '[1,2,3]', rules: [{ type: 'list_length', max: 1 }] }));
  assert.equal(report.results[0].reason, 'above_max');
  assert.ok(report.hints[0].includes('删减至少 2 项'));

  for (const [text, path, length] of [
    ['{"items":[1,2]}', ['items'], 2],
    ['{"a":{"b":[1]}}', ['a', 'b'], 1],
    ['[{"xs":[1,2]}]', [0, 'xs'], 2],
    ['{"groups":[{"items":[1,2,3]}]}', ['groups', 0, 'items'], 3],
    ['[1,2]', [], 2],
    ['[]', [], 0],
  ]) {
    report = assertReport(
      checkQuality({ text, rules: [{ type: 'list_length', path, equals: length }] }),
    );
    assert.equal(report.status, 'pass', `${text} ${JSON.stringify(path)}`);
    assert.equal(report.results[0].actual, length);
  }

  report = assertReport(
    checkQuality({ text: '{"items":[1,2]}', rules: [{ type: 'list_length', path: ['missing'], min: 1 }] }),
  );
  assert.equal(report.results[0].reason, 'path_missing');
  report = assertReport(
    checkQuality({ text: '{"0":[1,2]}', rules: [{ type: 'list_length', path: [0], min: 1 }] }),
  );
  assert.equal(report.results[0].reason, 'path_missing');
  report = assertReport(
    checkQuality({ text: '[[1,2]]', rules: [{ type: 'list_length', path: ['0'], min: 1 }] }),
  );
  assert.equal(report.results[0].reason, 'path_missing');
  report = assertReport(
    checkQuality({ text: '[10]', rules: [{ type: 'list_length', path: [1], min: 1 }] }),
  );
  assert.equal(report.results[0].reason, 'path_missing');

  report = assertReport(
    checkQuality({ text: '{"items":"no"}', rules: [{ type: 'list_length', path: ['items'], min: 1 }] }),
  );
  assert.equal(report.results[0].reason, 'not_array');
  report = assertReport(checkQuality({ text: 'not json', rules: [{ type: 'list_length', min: 1 }] }));
  assert.equal(report.results[0].reason, 'not_json');
  assert.ok(report.hints[0].includes('纯 JSON'));
});

test('number_tolerance checks finite JSON numbers at a path and stays inclusive', () => {
  const cases = [
    ['{"v":0.1}', ['v'], 0.1, 1e-9, true],
    ['{"v":0.100000001}', ['v'], 0.1, 1e-8, true],
    ['{"v":0.12}', ['v'], 0.1, 0.01, false],
    ['{"v":1.5}', ['v'], 1, 0.5, true],
    ['1.5', [], 1.5, 0, true],
    ['-2.5', [], -2.5, 0, true],
    ['{"v":2}', ['v'], 1, 0, false],
    ['{"v":-3}', ['v'], -4, 1, true],
  ];
  for (const [text, path, expected, tolerance, pass] of cases) {
    const report = assertReport(
      checkQuality({ text, rules: [{ type: 'number_tolerance', path, expected, tolerance }] }),
    );
    assert.equal(report.status, pass ? 'pass' : 'fail', `${text} ${expected} ${tolerance}`);
    if (!pass) {
      assert.equal(report.results[0].reason, 'out_of_tolerance');
      assert.equal(report.results[0].actual, undefined);
      assert.ok(report.hints[0].includes('expected±tolerance'));
    }
  }

  for (const [text, path] of [
    ['{"v":"1"}', ['v']],
    ['{"v":null}', ['v']],
    ['{"v":true}', ['v']],
    ['{"v":[1]}', ['v']],
    ['1e400', []],
  ]) {
    const report = assertReport(
      checkQuality({ text, rules: [{ type: 'number_tolerance', path, expected: 1, tolerance: 1 }] }),
    );
    assert.equal(report.results[0].reason, 'not_number', text);
  }

  let report = assertReport(
    checkQuality({ text: '{"v":1}', rules: [{ type: 'number_tolerance', path: ['missing'], expected: 1, tolerance: 0 }] }),
  );
  assert.equal(report.results[0].reason, 'path_missing');
  report = assertReport(
    checkQuality({ text: 'not json', rules: [{ type: 'number_tolerance', expected: 1, tolerance: 0 }] }),
  );
  assert.equal(report.results[0].reason, 'not_json');
});

test('empty, missing, malformed, or unknown inputs return invalid, never pass', () => {
  for (const input of [undefined, null, [], 'text', 42, true]) {
    const report = expectInvalid(input, 'invalid_input');
    assert.equal(report.total, 0);
  }
  assert.equal(checkQuality().status, 'invalid');

  const baseRule = { type: 'char_count', equals: 3 };
  let report = expectInvalid({}, 'text_missing', { field: undefined });
  assert.ok(report.errors.some((error) => error.code === 'rules_missing'));
  expectInvalid({ text: 123, rules: [baseRule] }, 'text_invalid');
  expectInvalid({ text: 'a'.repeat(QUALITY_LIMITS.MAX_TEXT_UNITS + 1), rules: [baseRule] }, 'text_too_large');
  expectInvalid({ text: 'abc' }, 'rules_missing');
  expectInvalid({ text: 'abc', rules: 'nope' }, 'rules_invalid');
  report = expectInvalid({ text: 'abc', rules: [] }, 'rules_empty');
  assert.equal(report.total, 0);
  report = expectInvalid(
    { text: 'abc', rules: Array.from({ length: 65 }, () => ({ type: 'char_count', min: 0 })) },
    'rules_too_many',
  );
  assert.equal(report.total, 65);
  expectInvalid({ text: 'abc', rules: [baseRule], extra: true }, 'input_field_unknown');
  expectInvalid({ text: 'abc', rules: [baseRule], stopOnFirstFailure: 'yes' }, 'stop_invalid', {
    field: 'stopOnFirstFailure',
  });

  invalidRule(null, 'rule_invalid');
  invalidRule([], 'rule_invalid');
  invalidRule({}, 'rule_type_invalid', { field: 'type' });
  invalidRule({ type: 1 }, 'rule_type_invalid', { field: 'type' });
  invalidRule({ type: 'regex' }, 'rule_type_invalid', { field: 'type' });
  invalidRule({ type: 'char_count', min: 0, equal: 1 }, 'rule_field_unknown');
  invalidRule({ type: 'char_count' }, 'rule_bounds_missing');
  for (const rule of [
    { type: 'char_count', min: -1 },
    { type: 'char_count', min: 1.5 },
    { type: 'char_count', max: '3' },
    { type: 'char_count', equals: Number.MAX_SAFE_INTEGER },
    { type: 'char_count', max: QUALITY_LIMITS.MAX_COUNT + 1 },
  ]) {
    invalidRule(rule, 'rule_field_invalid');
  }
  invalidRule({ type: 'char_count', min: 5, max: 4 }, 'rule_bounds_conflict', { field: 'min' });
  invalidRule({ type: 'char_count', min: 5, equals: 4 }, 'rule_bounds_conflict', { field: 'equals' });
  invalidRule({ type: 'char_count', max: 3, equals: 4 }, 'rule_bounds_conflict', { field: 'equals' });

  invalidRule({ type: 'contains' }, 'rule_field_invalid', { field: 'values' });
  for (const values of [[], 'abc', [1], [''], ['a', 'a'], Array.from({ length: 33 }, (_, i) => `v${i}`), ['a'.repeat(513)]]) {
    invalidRule({ type: 'contains', values }, 'rule_field_invalid', { field: 'values' });
    invalidRule({ type: 'not_contains', values }, 'rule_field_invalid', { field: 'values' });
  }

  invalidRule({ type: 'json', requiredKeys: [] }, 'rule_field_invalid', { field: 'requiredKeys' });
  invalidRule({ type: 'json', exactKeys: [] }, 'rule_field_invalid', { field: 'exactKeys' });
  invalidRule({ type: 'json', requiredKeys: 'a' }, 'rule_field_invalid', { field: 'requiredKeys' });
  invalidRule({ type: 'json', exactKeys: [1] }, 'rule_field_invalid', { field: 'exactKeys' });
  invalidRule({ type: 'json', requiredKeys: ['a', 'a'] }, 'rule_field_invalid', { field: 'requiredKeys' });
  invalidRule({ type: 'json', exactKeys: ['a', 'a'] }, 'rule_field_invalid', { field: 'exactKeys' });
  invalidRule(
    { type: 'json', requiredKeys: Array.from({ length: 65 }, (_, i) => `k${i}`) },
    'rule_field_invalid',
    { field: 'requiredKeys' },
  );
  invalidRule({ type: 'json', exactKeys: Array.from({ length: 65 }, (_, i) => `k${i}`) }, 'rule_field_invalid', {
    field: 'exactKeys',
  });
  invalidRule({ type: 'json', requiredKeys: ['k'.repeat(129)] }, 'rule_field_invalid', { field: 'requiredKeys' });
  invalidRule({ type: 'json', exactKeys: ['k'.repeat(129)] }, 'rule_field_invalid', { field: 'exactKeys' });
  invalidRule({ type: 'json', requiredKeys: ['a'], exactKeys: ['b'] }, 'rule_keys_conflict', {
    field: 'requiredKeys',
  });

  for (const path of ['items', ['a', -1], ['a', 1.5], [null], [true], [QUALITY_LIMITS.MAX_COUNT + 1], ['k'.repeat(129)], Array.from({ length: 17 }, () => 'x')]) {
    invalidRule({ type: 'list_length', path, min: 1 }, 'rule_field_invalid', { field: 'path' });
    invalidRule({ type: 'number_tolerance', path, expected: 1, tolerance: 0 }, 'rule_field_invalid', {
      field: 'path',
    });
  }
  invalidRule({ type: 'list_length' }, 'rule_bounds_missing');
  invalidRule({ type: 'list_length', min: 2, max: 1 }, 'rule_bounds_conflict', { field: 'min' });
  invalidRule({ type: 'list_length', equals: -1 }, 'rule_field_invalid', { field: 'equals' });

  invalidRule({ type: 'number_tolerance', tolerance: 1 }, 'rule_field_invalid', { field: 'expected' });
  invalidRule({ type: 'number_tolerance', expected: '1', tolerance: 1 }, 'rule_field_invalid', { field: 'expected' });
  invalidRule({ type: 'number_tolerance', expected: NaN, tolerance: 1 }, 'rule_field_invalid', { field: 'expected' });
  invalidRule({ type: 'number_tolerance', expected: Infinity, tolerance: 1 }, 'rule_field_invalid', {
    field: 'expected',
  });
  invalidRule({ type: 'number_tolerance', expected: 1 }, 'rule_field_invalid', { field: 'tolerance' });
  invalidRule({ type: 'number_tolerance', expected: 1, tolerance: -1 }, 'rule_field_invalid', {
    field: 'tolerance',
  });
  invalidRule({ type: 'number_tolerance', expected: 1, tolerance: NaN }, 'rule_field_invalid', {
    field: 'tolerance',
  });
  invalidRule({ type: 'number_tolerance', expected: 1, tolerance: Infinity }, 'rule_field_invalid', {
    field: 'tolerance',
  });

  report = expectInvalid(
    { text: 'abc', rules: [baseRule, { type: 'contains', values: ['x'], extra: 1 }] },
    'rule_field_unknown',
    { rule: 2 },
  );
  assert.equal(report.total, 2);
  assert.equal(report.checked, 0);
  assert.equal(report.results.length, 0);
  assert.equal(report.passed, 0);
  assert.equal(report.failed, 0);

  const manyInvalid = checkQuality({
    text: 'x',
    rules: Array.from({ length: 64 }, () => ({ type: 'unknown' })),
  });
  assertReport(manyInvalid);
  assert.equal(manyInvalid.status, 'invalid');
  assert.equal(manyInvalid.errors.length, QUALITY_LIMITS.MAX_ERRORS);
  assert.equal(manyInvalid.errorsTruncated, true);
  assert.equal(manyInvalid.total, 64);
});

test('stopOnFirstFailure reports only evaluated rules and all-pass still checks all', () => {
  const rules = [
    { type: 'char_count', equals: 3 },
    { type: 'contains', values: ['Z'] },
    { type: 'line_count', equals: 1 },
    { type: 'not_contains', values: ['a'] },
  ];
  const snapshot = JSON.parse(JSON.stringify(rules));

  let report = assertReport(checkQuality({ text: 'abc', rules, stopOnFirstFailure: true }));
  assert.equal(report.status, 'fail');
  assert.equal(report.total, 4);
  assert.equal(report.checked, 2);
  assert.equal(report.passed, 1);
  assert.equal(report.failed, 1);
  assert.deepEqual(report.results.map((result) => result.index), [1, 2]);
  assert.equal(report.results[1].reason, 'missing_required');
  assert.equal(report.hints.length, 1);

  report = assertReport(checkQuality({ text: 'abc', rules, stopOnFirstFailure: false }));
  assert.equal(report.status, 'fail');
  assert.equal(report.total, 4);
  assert.equal(report.checked, 4);
  assert.equal(report.passed, 2);
  assert.equal(report.failed, 2);
  assert.deepEqual(report.results.map((result) => result.index), [1, 2, 3, 4]);
  assert.equal(report.hints.length, 2);
  assert.deepEqual(rules, snapshot);

  report = assertReport(
    checkQuality({
      text: 'abc',
      rules: [
        { type: 'char_count', equals: 3 },
        { type: 'line_count', equals: 1 },
        { type: 'contains', values: ['b'] },
      ],
      stopOnFirstFailure: true,
    }),
  );
  assert.equal(report.status, 'pass');
  assert.equal(report.checked, 3);
  assert.equal(report.total, 3);
  assert.equal(report.failed, 0);
});

test('reports never echo candidate text, rule literals, keys, paths, or numeric values', () => {
  const secrets = [
    'PRIVATE_CANDIDATE_abc123',
    'TOP_SECRET_VALUE',
    'MISSING_SECRET_XYZ',
    'SECRET_KEY_ONE',
    'SECRET_VALUE_ONE',
    'extra_secret',
    'SECRET_VALUE_TWO',
    'TOP_SECRET_KEY',
    'secret_number',
    '987654321.123',
    'SSN_LOOKUP',
  ];
  const reports = [];
  reports.push(
    checkQuality({
      text: 'PRIVATE_CANDIDATE_abc123 TOP_SECRET_VALUE',
      rules: [{ type: 'contains', values: ['MISSING_SECRET_XYZ', 'TOP_SECRET_VALUE'] }],
    }),
  );
  reports.push(
    checkQuality({
      text: 'PRIVATE_CANDIDATE_abc123 TOP_SECRET_VALUE',
      rules: [{ type: 'not_contains', values: ['TOP_SECRET_VALUE'] }],
    }),
  );
  reports.push(
    checkQuality({
      text: '{"SECRET_KEY_ONE":"SECRET_VALUE_ONE","extra_secret":"SECRET_VALUE_TWO"}',
      rules: [{ type: 'json', requiredKeys: ['SECRET_KEY_ONE', 'TOP_SECRET_KEY'], exactKeys: ['SECRET_KEY_ONE', 'TOP_SECRET_KEY'] }],
    }),
  );
  reports.push(
    checkQuality({
      text: '{"secret_number":987654321.123}',
      rules: [{ type: 'number_tolerance', path: ['secret_number'], expected: 42, tolerance: 0.01 }],
    }),
  );
  reports.push(
    checkQuality({
      text: '{"SECRET_KEY_ONE":[]}',
      rules: [{ type: 'list_length', path: ['SSN_LOOKUP'], min: 1 }],
    }),
  );
  reports.push(
    checkQuality({
      text: 'PRIVATE_CANDIDATE_abc123',
      rules: [{ type: 'json' }],
    }),
  );
  reports.push(
    checkQuality({
      text: 'PRIVATE_CANDIDATE_abc123',
      rules: [{ type: 'char_count', equals: 1 }],
    }),
  );

  for (const report of reports) {
    assertReport(report);
    assert.equal(report.status, 'fail');
    assert.equal(hasOwn(report, 'text'), false);
    const serialized = JSON.stringify(report);
    for (const secret of secrets) {
      assert.ok(!serialized.includes(secret), `report leaked ${secret}`);
    }
    for (const result of report.results) {
      assert.equal(hasOwn(result, 'value'), false);
      assert.equal(hasOwn(result, 'text'), false);
    }
    const blocks = tool.output.render({ text: 'PRIVATE_CANDIDATE_abc123' }, report);
    for (const secret of secrets) {
      assert.ok(!blocks[0].text.includes(secret), `render leaked ${secret}`);
    }
  }
});

test('upper bounds are inclusive for accepted sizes and limits', () => {
  const maxText = 'a'.repeat(QUALITY_LIMITS.MAX_TEXT_UNITS);
  let report = assertReport(
    checkQuality({ text: maxText, rules: [{ type: 'char_count', equals: QUALITY_LIMITS.MAX_TEXT_UNITS }] }),
  );
  assert.equal(report.status, 'pass');

  const maxRules = Array.from({ length: 64 }, () => ({ type: 'char_count', equals: 3 }));
  report = assertReport(checkQuality({ text: 'abc', rules: maxRules }));
  assert.equal(report.status, 'pass');
  assert.equal(report.checked, 64);

  const keys = Array.from({ length: 64 }, (_, index) => `key${index}`);
  const object = Object.fromEntries(keys.map((key, index) => [key, index]));
  report = assertReport(
    checkQuality({ text: JSON.stringify(object), rules: [{ type: 'json', requiredKeys: keys, exactKeys: keys }] }),
  );
  assert.equal(report.status, 'pass');

  const longKey = 'k'.repeat(128);
  report = assertReport(
    checkQuality({
      text: JSON.stringify({ [longKey]: 1 }),
      rules: [{ type: 'json', requiredKeys: [longKey], exactKeys: [longKey] }],
    }),
  );
  assert.equal(report.status, 'pass');

  const deepPath = Array.from({ length: 16 }, () => 'a');
  const deepJson = `${'{"a":'.repeat(16)}[]${'}'.repeat(16)}`;
  report = assertReport(
    checkQuality({ text: deepJson, rules: [{ type: 'list_length', path: deepPath, equals: 0 }] }),
  );
  assert.equal(report.status, 'pass');
  assert.equal(report.results[0].actual, 0);
});

test('verify.js is self-contained: no imports, eval, regex construction, or I/O globals', () => {
  const source = readFileSync(new URL('../verify.js', import.meta.url), 'utf8');
  for (const forbidden of ['import ', 'require(', 'eval(', 'new Function', 'RegExp', 'fetch(', 'process.', 'node:', 'XMLHttpRequest', 'WebSocket', 'setTimeout(', 'setInterval(']) {
    assert.ok(!source.includes(forbidden), `verify.js contains forbidden token: ${forbidden}`);
  }
  assert.ok(!source.includes('\nimport'));
});
