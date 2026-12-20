// Dependency-free, local, objective pre-delivery checks.
// This module performs no I/O, uses no eval, and accepts no user-supplied
// regular expressions or executable code. It never returns candidate text.

const TOOL_NAME = 'quality_check';

const RULE_TYPES = Object.freeze([
  'char_count',
  'line_count',
  'contains',
  'not_contains',
  'json',
  'list_length',
  'number_tolerance',
]);

const RESULT_REASONS = Object.freeze([
  'below_min',
  'above_max',
  'not_equal',
  'missing_required',
  'forbidden_present',
  'not_json',
  'root_not_object',
  'missing_required_keys',
  'missing_exact_keys',
  'extra_keys',
  'path_missing',
  'not_array',
  'not_number',
  'out_of_tolerance',
]);

export const QUALITY_LIMITS = Object.freeze({
  MAX_TEXT_UNITS: 65536,
  MAX_RULES: 64,
  MAX_LITERALS: 32,
  MAX_LITERAL_UNITS: 512,
  MAX_KEYS: 64,
  MAX_KEY_UNITS: 128,
  MAX_PATH_SEGMENTS: 16,
  MAX_COUNT: 1000000,
  MAX_ERRORS: 16,
});

const TYPE_SET = new Set(RULE_TYPES);
const INPUT_FIELDS = new Set(['text', 'rules', 'stopOnFirstFailure']);

const RULE_FIELDS = {
  char_count: new Set(['type', 'min', 'max', 'equals']),
  line_count: new Set(['type', 'min', 'max', 'equals']),
  contains: new Set(['type', 'values']),
  not_contains: new Set(['type', 'values']),
  json: new Set(['type', 'requiredKeys', 'exactKeys']),
  list_length: new Set(['type', 'path', 'min', 'max', 'equals']),
  number_tolerance: new Set(['type', 'path', 'expected', 'tolerance']),
};

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isCountValue(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= QUALITY_LIMITS.MAX_COUNT;
}

function addError(state, code, rule, field) {
  if (state.errors.length >= QUALITY_LIMITS.MAX_ERRORS) {
    state.truncated = true;
    return;
  }
  const error = { code };
  if (rule !== undefined) error.rule = rule;
  if (field !== undefined) error.field = field;
  state.errors.push(error);
}

function normalizeStringList(value, field, ruleIndex, options, state) {
  if (!Array.isArray(value) || value.length === 0 || value.length > options.maxItems) {
    addError(state, 'rule_field_invalid', ruleIndex, field);
    return null;
  }
  const seen = new Set();
  const result = [];
  for (let index = 0; index < value.length; index += 1) {
    const item = value[index];
    if (
      typeof item !== 'string' ||
      item.length > options.maxUnits ||
      (options.nonEmpty && item.length === 0) ||
      seen.has(item)
    ) {
      addError(state, 'rule_field_invalid', ruleIndex, field);
      return null;
    }
    seen.add(item);
    result.push(item);
  }
  return result;
}

function normalizeBounds(rule, ruleIndex, state) {
  let present = false;
  let valid = true;
  const bounds = {};
  for (const field of ['min', 'max', 'equals']) {
    if (!hasOwn(rule, field)) continue;
    present = true;
    const value = rule[field];
    if (!isCountValue(value)) {
      addError(state, 'rule_field_invalid', ruleIndex, field);
      valid = false;
    } else {
      bounds[field] = value;
    }
  }
  if (!present) {
    addError(state, 'rule_bounds_missing', ruleIndex);
    return null;
  }
  if (!valid) return null;
  if (bounds.min !== undefined && bounds.max !== undefined && bounds.min > bounds.max) {
    addError(state, 'rule_bounds_conflict', ruleIndex, 'min');
    return null;
  }
  if (
    bounds.equals !== undefined &&
    ((bounds.min !== undefined && bounds.equals < bounds.min) ||
      (bounds.max !== undefined && bounds.equals > bounds.max))
  ) {
    addError(state, 'rule_bounds_conflict', ruleIndex, 'equals');
    return null;
  }
  return bounds;
}

function normalizePath(rule, ruleIndex, state) {
  if (!hasOwn(rule, 'path')) return [];
  const value = rule.path;
  if (!Array.isArray(value) || value.length > QUALITY_LIMITS.MAX_PATH_SEGMENTS) {
    addError(state, 'rule_field_invalid', ruleIndex, 'path');
    return null;
  }
  const path = [];
  for (let index = 0; index < value.length; index += 1) {
    const segment = value[index];
    if (typeof segment === 'string') {
      if (segment.length > QUALITY_LIMITS.MAX_KEY_UNITS) {
        addError(state, 'rule_field_invalid', ruleIndex, 'path');
        return null;
      }
      path.push(segment);
    } else if (typeof segment === 'number') {
      if (!isCountValue(segment)) {
        addError(state, 'rule_field_invalid', ruleIndex, 'path');
        return null;
      }
      path.push(segment);
    } else {
      addError(state, 'rule_field_invalid', ruleIndex, 'path');
      return null;
    }
  }
  return path;
}

function normalizeRule(rule, ruleIndex, state) {
  if (!isRecord(rule)) {
    addError(state, 'rule_invalid', ruleIndex);
    return null;
  }
  if (!hasOwn(rule, 'type') || typeof rule.type !== 'string' || !TYPE_SET.has(rule.type)) {
    addError(state, 'rule_type_invalid', ruleIndex, 'type');
    return null;
  }
  const type = rule.type;
  const allowed = RULE_FIELDS[type];
  for (const key of Object.keys(rule)) {
    if (!allowed.has(key)) {
      addError(state, 'rule_field_unknown', ruleIndex);
      return null;
    }
  }

  if (type === 'char_count' || type === 'line_count') {
    const bounds = normalizeBounds(rule, ruleIndex, state);
    return bounds === null ? null : { type, bounds };
  }

  if (type === 'contains' || type === 'not_contains') {
    if (!hasOwn(rule, 'values')) {
      addError(state, 'rule_field_invalid', ruleIndex, 'values');
      return null;
    }
    const values = normalizeStringList(
      rule.values,
      'values',
      ruleIndex,
      {
        maxItems: QUALITY_LIMITS.MAX_LITERALS,
        maxUnits: QUALITY_LIMITS.MAX_LITERAL_UNITS,
        nonEmpty: true,
      },
      state,
    );
    return values === null ? null : { type, values };
  }

  if (type === 'json') {
    let valid = true;
    let requiredKeys;
    let exactKeys;
    if (hasOwn(rule, 'requiredKeys')) {
      requiredKeys = normalizeStringList(
        rule.requiredKeys,
        'requiredKeys',
        ruleIndex,
        {
          maxItems: QUALITY_LIMITS.MAX_KEYS,
          maxUnits: QUALITY_LIMITS.MAX_KEY_UNITS,
          nonEmpty: false,
        },
        state,
      );
      if (requiredKeys === null) valid = false;
    }
    if (hasOwn(rule, 'exactKeys')) {
      exactKeys = normalizeStringList(
        rule.exactKeys,
        'exactKeys',
        ruleIndex,
        {
          maxItems: QUALITY_LIMITS.MAX_KEYS,
          maxUnits: QUALITY_LIMITS.MAX_KEY_UNITS,
          nonEmpty: false,
        },
        state,
      );
      if (exactKeys === null) valid = false;
    }
    if (requiredKeys !== undefined && requiredKeys !== null && exactKeys !== undefined && exactKeys !== null) {
      const exactSet = new Set(exactKeys);
      for (const key of requiredKeys) {
        if (!exactSet.has(key)) {
          addError(state, 'rule_keys_conflict', ruleIndex, 'requiredKeys');
          valid = false;
          break;
        }
      }
    }
    if (!valid) return null;
    const normalized = { type };
    if (requiredKeys !== undefined) normalized.requiredKeys = requiredKeys;
    if (exactKeys !== undefined) normalized.exactKeys = exactKeys;
    return normalized;
  }

  if (type === 'list_length') {
    const bounds = normalizeBounds(rule, ruleIndex, state);
    if (bounds === null) return null;
    const path = normalizePath(rule, ruleIndex, state);
    if (path === null) return null;
    return { type, path, bounds };
  }

  // number_tolerance
  let valid = true;
  if (!hasOwn(rule, 'expected') || !isFiniteNumber(rule.expected)) {
    addError(state, 'rule_field_invalid', ruleIndex, 'expected');
    valid = false;
  }
  if (
    !hasOwn(rule, 'tolerance') ||
    !isFiniteNumber(rule.tolerance) ||
    rule.tolerance < 0
  ) {
    addError(state, 'rule_field_invalid', ruleIndex, 'tolerance');
    valid = false;
  }
  const path = normalizePath(rule, ruleIndex, state);
  if (path === null) valid = false;
  if (!valid) return null;
  return { type, path, expected: rule.expected, tolerance: rule.tolerance };
}

function codePointCount(text) {
  return Array.from(text).length;
}

function lineCount(text) {
  if (text.length === 0) return 0;
  let lines = 1;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 13) {
      lines += 1;
      if (text.charCodeAt(index + 1) === 10) index += 1;
    } else if (code === 10) {
      lines += 1;
    }
  }
  return lines;
}

function tryParseJson(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

function resolvePath(root, path) {
  let current = root;
  for (const segment of path) {
    if (typeof segment === 'string') {
      if (!isRecord(current) || !hasOwn(current, segment)) return { found: false };
      current = current[segment];
    } else {
      if (!Array.isArray(current) || segment >= current.length) return { found: false };
      current = current[segment];
    }
  }
  return { found: true, value: current };
}

function metricReason(actual, bounds) {
  if (bounds.equals !== undefined) return actual === bounds.equals ? undefined : 'not_equal';
  if (bounds.min !== undefined && actual < bounds.min) return 'below_min';
  if (bounds.max !== undefined && actual > bounds.max) return 'above_max';
  return undefined;
}

function evaluateRule(rule, index, text) {
  if (rule.type === 'char_count') {
    const actual = codePointCount(text);
    const reason = metricReason(actual, rule.bounds);
    const result = { index, type: rule.type, pass: reason === undefined, actual };
    if (reason !== undefined) result.reason = reason;
    return result;
  }

  if (rule.type === 'line_count') {
    const actual = lineCount(text);
    const reason = metricReason(actual, rule.bounds);
    const result = { index, type: rule.type, pass: reason === undefined, actual };
    if (reason !== undefined) result.reason = reason;
    return result;
  }

  if (rule.type === 'contains') {
    const missing = [];
    for (let index = 0; index < rule.values.length; index += 1) {
      if (text.indexOf(rule.values[index]) === -1) missing.push(index);
    }
    if (missing.length === 0) return { index, type: rule.type, pass: true };
    return { index, type: rule.type, pass: false, reason: 'missing_required', missing };
  }

  if (rule.type === 'not_contains') {
    const found = [];
    for (let index = 0; index < rule.values.length; index += 1) {
      if (text.indexOf(rule.values[index]) !== -1) found.push(index);
    }
    if (found.length === 0) return { index, type: rule.type, pass: true };
    return { index, type: rule.type, pass: false, reason: 'forbidden_present', found };
  }

  if (rule.type === 'json') {
    const parsed = tryParseJson(text);
    if (!parsed.ok) return { index, type: rule.type, pass: false, reason: 'not_json' };
    const hasRequired = rule.requiredKeys !== undefined;
    const hasExact = rule.exactKeys !== undefined;
    if (!hasRequired && !hasExact) return { index, type: rule.type, pass: true };
    if (!isRecord(parsed.value)) {
      return { index, type: rule.type, pass: false, reason: 'root_not_object' };
    }
    const ownKeys = Object.keys(parsed.value);
    const keySet = new Set(ownKeys);
    const missingRequired = [];
    const missingExact = [];
    let extraKeys = 0;
    if (hasRequired) {
      for (let index = 0; index < rule.requiredKeys.length; index += 1) {
        if (!keySet.has(rule.requiredKeys[index])) missingRequired.push(index);
      }
    }
    if (hasExact) {
      const exactSet = new Set(rule.exactKeys);
      for (let index = 0; index < rule.exactKeys.length; index += 1) {
        if (!keySet.has(rule.exactKeys[index])) missingExact.push(index);
      }
      for (const key of ownKeys) {
        if (!exactSet.has(key)) extraKeys += 1;
      }
    }
    let reason;
    if (missingRequired.length > 0) reason = 'missing_required_keys';
    else if (missingExact.length > 0) reason = 'missing_exact_keys';
    else if (extraKeys > 0) reason = 'extra_keys';
    const result = { index, type: rule.type, pass: reason === undefined };
    if (reason !== undefined) result.reason = reason;
    if (missingRequired.length > 0) result.missingRequired = missingRequired;
    if (missingExact.length > 0) result.missingExact = missingExact;
    if (extraKeys > 0) result.extraKeys = extraKeys;
    return result;
  }

  if (rule.type === 'list_length') {
    const parsed = tryParseJson(text);
    if (!parsed.ok) return { index, type: rule.type, pass: false, reason: 'not_json' };
    const target = resolvePath(parsed.value, rule.path);
    if (!target.found) return { index, type: rule.type, pass: false, reason: 'path_missing' };
    if (!Array.isArray(target.value)) {
      return { index, type: rule.type, pass: false, reason: 'not_array' };
    }
    const actual = target.value.length;
    const reason = metricReason(actual, rule.bounds);
    const result = { index, type: rule.type, pass: reason === undefined, actual };
    if (reason !== undefined) result.reason = reason;
    return result;
  }

  // number_tolerance
  const parsed = tryParseJson(text);
  if (!parsed.ok) return { index, type: rule.type, pass: false, reason: 'not_json' };
  const target = resolvePath(parsed.value, rule.path);
  if (!target.found) return { index, type: rule.type, pass: false, reason: 'path_missing' };
  if (!isFiniteNumber(target.value)) {
    return { index, type: rule.type, pass: false, reason: 'not_number' };
  }
  if (Math.abs(target.value - rule.expected) <= rule.tolerance) {
    return { index, type: rule.type, pass: true };
  }
  return { index, type: rule.type, pass: false, reason: 'out_of_tolerance' };
}

function metricHint(index, label, result, bounds, unit) {
  const head = `规则 #${index}（${label}）：当前 ${result.actual} ${unit}，`;
  if (result.reason === 'below_min') {
    return `${head}至少需要 ${bounds.min} ${unit}，补足 ${bounds.min - result.actual} ${unit}。`;
  }
  if (result.reason === 'above_max') {
    return `${head}最多允许 ${bounds.max} ${unit}，删减至少 ${result.actual - bounds.max} ${unit}。`;
  }
  if (result.reason === 'not_equal') {
    const difference = Math.abs(result.actual - bounds.equals);
    const action = result.actual < bounds.equals ? '补足' : '删减';
    return `${head}需要恰好 ${bounds.equals} ${unit}，${action} ${difference} ${unit}。`;
  }
  return `规则 #${index}（${label}）：未满足长度约束，请按该规则的要求调整。`;
}

function jsonSyntaxHint(index, label) {
  return `规则 #${index}（${label}）：候选必须是单个纯 JSON 值；不要添加代码围栏、注释或 JSON 以外的文字。`;
}

function buildHint(rule, result) {
  const index = result.index;
  if (rule.type === 'char_count') {
    return metricHint(index, '字数', result, rule.bounds, '个字符');
  }
  if (rule.type === 'line_count') {
    return metricHint(index, '行数', result, rule.bounds, '行');
  }
  if (rule.type === 'contains') {
    return `规则 #${index}（必含）：仍缺少 ${result.missing.length} 个片段；请按该规则 values 的顺序逐字补齐（区分大小写）。`;
  }
  if (rule.type === 'not_contains') {
    return `规则 #${index}（禁含）：仍有 ${result.found.length} 个禁用片段出现；请删除或改写这些片段。`;
  }
  if (rule.type === 'json') {
    if (result.reason === 'not_json') return jsonSyntaxHint(index, 'JSON');
    if (result.reason === 'root_not_object') {
      return `规则 #${index}（JSON 键）：顶层必须是 JSON 对象，才能核验键集合。`;
    }
    const parts = [];
    if (result.missingRequired !== undefined && result.missingRequired.length > 0) {
      parts.push(`缺少 ${result.missingRequired.length} 个必需键`);
    }
    if (result.missingExact !== undefined && result.missingExact.length > 0) {
      parts.push(`缺少 ${result.missingExact.length} 个精确键集合中的键`);
    }
    if (result.extraKeys !== undefined && result.extraKeys > 0) {
      parts.push(`多出 ${result.extraKeys} 个键`);
    }
    return `规则 #${index}（JSON 键）：${parts.join('；')}；请按该规则的键列表修正顶层键。`;
  }
  if (rule.type === 'list_length') {
    if (result.reason === 'not_json') return jsonSyntaxHint(index, '列表长度');
    if (result.reason === 'path_missing') {
      return `规则 #${index}（列表长度）：按 path 找不到目标；请核对 JSON 路径与结构。`;
    }
    if (result.reason === 'not_array') {
      return `规则 #${index}（列表长度）：path 指向的值不是数组；请改为数组或修正 path。`;
    }
    return metricHint(index, '列表长度', result, rule.bounds, '项');
  }
  if (result.reason === 'not_json') return jsonSyntaxHint(index, '数值容差');
  if (result.reason === 'path_missing') {
    return `规则 #${index}（数值容差）：按 path 找不到目标；请核对 JSON 路径与结构。`;
  }
  if (result.reason === 'not_number') {
    return `规则 #${index}（数值容差）：path 指向的值不是有限 JSON 数字；请改为数字。`;
  }
  return `规则 #${index}（数值容差）：数值不在 expected±tolerance 范围内；请调整到要求的容差内。`;
}

function invalidReport(state, total) {
  const report = {
    status: 'invalid',
    ok: false,
    scope: 'objective_constraints_only',
    checked: 0,
    total,
    passed: 0,
    failed: 0,
    results: [],
    errors: state.errors,
    hints: ['修正 errors 指出的输入问题后重试；本次未核验任何约束。'],
  };
  if (state.truncated) report.errorsTruncated = true;
  return report;
}

/**
 * Purely evaluate candidate text against explicit objective rules.
 * Returns a fresh plain JSON value; never throws for malformed input.
 *
 * @param {unknown} input
 * @returns {object}
 */
export function checkQuality(input) {
  const state = { errors: [], truncated: false };
  if (!isRecord(input)) {
    addError(state, 'invalid_input');
    return invalidReport(state, 0);
  }

  let text = '';
  if (!hasOwn(input, 'text')) {
    addError(state, 'text_missing');
  } else if (typeof input.text !== 'string') {
    addError(state, 'text_invalid');
  } else if (input.text.length > QUALITY_LIMITS.MAX_TEXT_UNITS) {
    addError(state, 'text_too_large');
  } else {
    text = input.text;
  }

  let total = 0;
  let normalized = null;
  if (!hasOwn(input, 'rules')) {
    addError(state, 'rules_missing');
  } else if (!Array.isArray(input.rules)) {
    addError(state, 'rules_invalid');
  } else {
    const rules = input.rules;
    total = rules.length;
    if (rules.length === 0) {
      addError(state, 'rules_empty');
    } else if (rules.length > QUALITY_LIMITS.MAX_RULES) {
      addError(state, 'rules_too_many');
    } else {
      normalized = [];
      for (let index = 0; index < rules.length; index += 1) {
        const item = normalizeRule(rules[index], index + 1, state);
        if (item === null) normalized = null;
        else if (normalized !== null) normalized.push(item);
      }
    }
  }

  for (const key of Object.keys(input)) {
    if (!INPUT_FIELDS.has(key)) {
      addError(state, 'input_field_unknown');
      break;
    }
  }

  let stopOnFirstFailure = false;
  if (hasOwn(input, 'stopOnFirstFailure')) {
    if (typeof input.stopOnFirstFailure !== 'boolean') {
      addError(state, 'stop_invalid', undefined, 'stopOnFirstFailure');
    } else {
      stopOnFirstFailure = input.stopOnFirstFailure;
    }
  }

  if (state.errors.length > 0 || normalized === null) {
    return invalidReport(state, total);
  }

  const results = [];
  const hints = [];
  let passed = 0;
  let failed = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    const rule = normalized[index];
    const result = evaluateRule(rule, index + 1, text);
    results.push(result);
    if (result.pass) {
      passed += 1;
    } else {
      failed += 1;
      hints.push(buildHint(rule, result));
      if (stopOnFirstFailure) break;
    }
  }
  const checked = results.length;
  const status = failed === 0 && checked === total && total > 0 ? 'pass' : 'fail';
  return {
    status,
    ok: status === 'pass',
    scope: 'objective_constraints_only',
    checked,
    total,
    passed,
    failed,
    results,
    errors: [],
    hints,
  };
}

export const verify = checkQuality;

function countFields() {
  return {
    min: { type: 'integer', description: 'Inclusive lower bound; integer 0..1000000.' },
    max: { type: 'integer', description: 'Inclusive upper bound; integer 0..1000000.' },
    equals: { type: 'integer', description: 'Exact required value; integer 0..1000000.' },
  };
}

function pathField() {
  return {
    type: 'array',
    description:
      'Optional JSON path, max 16 segments: strings select object keys, non-negative integers select array indexes. Omit or use [] for the root.',
    items: {
      oneOf: [{ type: 'string' }, { type: 'integer' }],
    },
  };
}

function ruleSchema(type, description, extraProperties, extraRequired) {
  return {
    type: 'object',
    description,
    additionalProperties: false,
    required: ['type', ...extraRequired],
    properties: {
      type: { type: 'string', enum: [type] },
      ...extraProperties,
    },
  };
}

function buildParametersSchema() {
  return {
    type: 'object',
    description: 'Candidate text and objective rules to verify before delivery.',
    additionalProperties: false,
    required: ['text', 'rules'],
    properties: {
      text: {
        type: 'string',
        description:
          'Non-sensitive candidate text. Max 65536 UTF-16 code units. For JSON rules it must be one pure JSON value with no fences or extra prose. Never pass secrets.',
      },
      rules: {
        type: 'array',
        description:
          'Non-empty list of 1..64 objective rules. All must pass unless stopOnFirstFailure is true. Empty, missing, unknown, or invalid rules make the result invalid, never pass.',
        items: {
          oneOf: [
            ruleSchema(
              'char_count',
              'Count Unicode code points, including line breaks. Give at least one of min, max, equals; min<=max and equals must be consistent with any min/max.',
              countFields(),
              [],
            ),
            ruleSchema(
              'line_count',
              'Count lines: empty text is 0; CRLF, CR, and LF each end a line; a trailing break starts another (possibly empty) line. Give at least one of min, max, equals; min<=max and equals must be consistent with any min/max.',
              countFields(),
              [],
            ),
            ruleSchema(
              'contains',
              'All listed literal substrings must occur in the text. Case-sensitive, no regex, no normalization.',
              {
                values: {
                  type: 'array',
                  description: '1..32 unique non-empty literal strings; each max 512 UTF-16 code units.',
                  items: { type: 'string' },
                },
              },
              ['values'],
            ),
            ruleSchema(
              'not_contains',
              'None of the listed literal substrings may occur in the text. Case-sensitive, no regex, no normalization.',
              {
                values: {
                  type: 'array',
                  description: '1..32 unique non-empty literal strings; each max 512 UTF-16 code units.',
                  items: { type: 'string' },
                },
              },
              ['values'],
            ),
            ruleSchema(
              'json',
              'The whole text must parse as one pure JSON value (optional surrounding whitespace; no fences or prose). Key constraints apply to a top-level object and can be omitted to check syntax only.',
              {
                requiredKeys: {
                  type: 'array',
                  description: '1..64 unique top-level keys that must be present; each key max 128 UTF-16 code units.',
                  items: { type: 'string' },
                },
                exactKeys: {
                  type: 'array',
                  description: '1..64 unique keys that must equal the top-level object key set (no missing or extra keys); each max 128 UTF-16 code units. Must include every requiredKeys entry when both are given.',
                  items: { type: 'string' },
                },
              },
              [],
            ),
            ruleSchema(
              'list_length',
              'Parse the text as pure JSON, follow path, require an array, and check its length. Give at least one of min, max, equals; min<=max and equals must be consistent with any min/max.',
              { path: pathField(), ...countFields() },
              [],
            ),
            ruleSchema(
              'number_tolerance',
              'Parse the text as pure JSON, follow path, require a finite JSON number, and check |value - expected| <= tolerance. Numbers use JavaScript finite double semantics.',
              {
                path: pathField(),
                expected: { type: 'number', description: 'Required finite target number.' },
                tolerance: {
                  type: 'number',
                  description: 'Required finite non-negative absolute tolerance; comparison is inclusive.',
                },
              },
              ['expected', 'tolerance'],
            ),
          ],
        },
      },
      stopOnFirstFailure: {
        type: 'boolean',
        description: 'When true, stop after the first failed rule; unevaluated rules are omitted from results. Defaults to false.',
      },
    },
  };
}

function integerArraySchema() {
  return { type: 'array', items: { type: 'integer' } };
}

function buildOutputSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['status', 'ok', 'scope', 'checked', 'total', 'passed', 'failed', 'results', 'errors', 'hints'],
    properties: {
      status: { type: 'string', enum: ['pass', 'fail', 'invalid'] },
      ok: { type: 'boolean' },
      scope: { type: 'string', enum: ['objective_constraints_only'] },
      checked: { type: 'integer' },
      total: { type: 'integer' },
      passed: { type: 'integer' },
      failed: { type: 'integer' },
      results: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['index', 'type', 'pass'],
          properties: {
            index: { type: 'integer' },
            type: { type: 'string', enum: [...RULE_TYPES] },
            pass: { type: 'boolean' },
            reason: { type: 'string', enum: [...RESULT_REASONS] },
            actual: { type: 'integer' },
            missing: integerArraySchema(),
            found: integerArraySchema(),
            missingRequired: integerArraySchema(),
            missingExact: integerArraySchema(),
            extraKeys: { type: 'integer' },
          },
        },
      },
      errors: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['code'],
          properties: {
            code: { type: 'string' },
            rule: { type: 'integer' },
            field: { type: 'string' },
          },
        },
      },
      errorsTruncated: { type: 'boolean' },
      hints: { type: 'array', items: { type: 'string' } },
    },
  };
}

const TOOL_DESCRIPTION =
  'Objective, local pre-delivery checks for non-sensitive candidate text against explicit rules. ' +
  'Checks only: Unicode code-point count, line count, case-sensitive literal includes/excludes, whole-text pure JSON syntax plus top-level required/exact keys, JSON array length, and numeric tolerance. ' +
  'No semantic, factual, stylistic, or safety judgment: status "pass" only means every listed rule passed. ' +
  'No eval, user-supplied regex, files, network, or environment access. All inputs are bounded; empty, missing, unknown, or invalid rules return status "invalid", never pass. ' +
  'Reports contain rule indexes, reason codes, aggregate counts, and short hints, never candidate text. Do not submit secrets; this tool does not detect sensitive content.';

/**
 * Create a fresh ToolDefinition for `quality_check`.
 * The definition is stateless and safe to register on one agent's scoped context.
 *
 * @returns {object}
 */
export function createQualityCheckTool() {
  return {
    name: TOOL_NAME,
    description: TOOL_DESCRIPTION,
    parameters: buildParametersSchema(),
    output: {
      schema: buildOutputSchema(),
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value) }];
      },
    },
    isConcurrencySafe() {
      return true;
    },
    async execute(args) {
      return checkQuality(args);
    },
  };
}

/** Ready-to-register ToolDefinition. Use a fresh copy from createQualityCheckTool() if registering more than once. */
export const qualityCheckTool = createQualityCheckTool();

/** Exported for discoverability and assertions. */
export const QUALITY_CHECK_TOOL_NAME = TOOL_NAME;

function isRegisterable(service) {
  return typeof service === 'object' && service !== null && typeof service.register === 'function';
}

/**
 * Register quality_check on the specified agent's scoped Tools service and
 * return an idempotent cleanup function. Prefer agent.ctx.tools; otherwise use
 * the supplied ctx.tools, which the caller must already have scoped to that
 * agent. This function never registers on an unscoped/global context itself.
 *
 * @param {object | undefined} ctx - fallback context, already scoped to the agent.
 * @param {object | undefined} agent - target agent; agent.ctx.tools takes precedence.
 * @returns {() => void} idempotent disposer for this registration.
 */
export function registerCheck(ctx, agent) {
  const agentTools = agent !== null && agent !== undefined && agent.ctx !== null && agent.ctx !== undefined
    ? agent.ctx.tools
    : undefined;
  const fallbackTools = ctx !== null && ctx !== undefined ? ctx.tools : undefined;
  const tools = isRegisterable(agentTools) ? agentTools : isRegisterable(fallbackTools) ? fallbackTools : null;
  if (tools === null) {
    throw new TypeError('registerCheck requires agent.ctx.tools or an agent-scoped ctx.tools');
  }
  const unregister = tools.register(createQualityCheckTool());
  let active = true;
  return function disposeQualityCheck() {
    if (!active) return;
    active = false;
    if (typeof unregister === 'function') unregister();
  };
}
