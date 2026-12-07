import { Caster } from './Caster.js';
import { EnviumConfigError, EnviumParseError } from '../errors.js';
import { resolveLimits } from '../limits.js';
import type {
  DuplicatePolicy,
  EnvData,
  EnvGroup,
  EnviumLogger,
  ParseLimits,
  ParseMetadata,
  ParseOptions,
  ParseResult,
} from '../types/index.js';
import { assertValidEnvKey, assertValidGroupName, safeGet, safeSet } from '../utils/safeObject.js';

const GROUP_CLOSE_RE = /^<\/([^>]+)>$|^\[\/([^\]]+)\]$/;
const GROUP_INLINE_RE = /^[<\[]\s*([^>\]\s]+)\s*[>\]]\s+(.+)$/;
const GROUP_OPEN_RE = /^[<\[]\s*([^>\]\s]+)\s*[>\]]$/;
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

interface ParserState {
  data: EnvData;
  groups: string[];
  limits: ParseLimits;
  onDuplicate: DuplicatePolicy;
  source: string;
  logger?: Pick<EnviumLogger, 'warn'>;
  count: number;
  seen: Map<string, number>;
  style: 'flat' | 'grouped';
}

function parseError(message: string, code: EnviumParseError['code'], state: ParserState, line: number, path?: string): EnviumParseError {
  const location = state.source ? `${state.source}:${line}` : `line ${line}`;
  return new EnviumParseError(`${message} (${location})`, code, {
    line,
    ...(path === undefined ? {} : { path }),
  });
}

/**
 * Removes a trailing `# comment` that is outside quotes. A `#` is only treated
 * as a comment when preceded by whitespace, so URLs with fragments survive.
 */
function stripInlineComment(raw: string): string {
  let quote: string | null = null;

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];

    if (quote) {
      if (char === '\\') {
        index += 1;
      } else if (char === quote) {
        quote = null;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (char === '#' && (index === 0 || /\s/.test(raw[index - 1] ?? ''))) {
      return raw.slice(0, index).trimEnd();
    }
  }

  return raw;
}

function unescapeQuoted(value: string, quote: string): string {
  return value.replace(/\\(\\|'|"|n|r|t)/g, (_match, token: string) => {
    switch (token) {
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case '\\':
        return '\\';
      case "'":
        return "'";
      case '"':
        return '"';
      default:
        return token;
    }
  }).replace(new RegExp(`\\\\${quote}`, 'g'), quote);
}

function parseValue(raw: string, state: ParserState, line: number): string | number | boolean {
  if (raw.length === 0) return '';

  const quote = raw[0];
  if (quote === '"' || quote === "'") {
    if (raw.length < 2 || raw[raw.length - 1] !== quote) {
      throw parseError('Unbalanced quotes in value.', 'ENVIUM_PARSE_UNBALANCED_QUOTE', state, line);
    }
    // Quoted values are always strings: quoting is how users opt out of casting.
    return unescapeQuoted(raw.slice(1, -1), quote);
  }

  if (CONTROL_CHARS_RE.test(raw)) {
    throw parseError('Control characters are not allowed in values.', 'ENVIUM_PARSE_INVALID_LINE', state, line);
  }

  return Caster.cast(raw);
}

function handleDuplicate(state: ParserState, path: string, line: number): void {
  const previous = state.seen.get(path);
  if (previous === undefined) {
    state.seen.set(path, line);
    return;
  }

  if (state.onDuplicate === 'error') {
    throw parseError(
      `Duplicate key '${path}' (first defined on line ${previous}).`,
      'ENVIUM_PARSE_DUPLICATE_KEY',
      state,
      line,
      path
    );
  }

  if (state.onDuplicate === 'warn') {
    state.logger?.warn(
      `Duplicate key '${path}' on line ${line}; the last value wins (first seen on line ${previous}).`
    );
  }

  state.seen.set(path, line);
}

function ensureGroup(state: ParserState, name: string, line: number): EnvGroup {
  assertValidGroupName(name);

  const existing = safeGet(state.data, name);
  if (existing !== undefined && (typeof existing !== 'object' || existing === null)) {
    handleDuplicate(state, name, line);
    const group: EnvGroup = {};
    safeSet(state.data, name, group);
    if (!state.groups.includes(name)) state.groups.push(name);
    state.style = 'grouped';
    return group;
  }

  if (existing !== undefined) {
    if (!state.groups.includes(name)) state.groups.push(name);
    state.style = 'grouped';
    return existing as EnvGroup;
  }

  const group: EnvGroup = {};
  safeSet(state.data, name, group);
  state.groups.push(name);
  state.style = 'grouped';
  return group;
}

function assign(
  state: ParserState,
  group: EnvGroup,
  groupPath: string[],
  key: string,
  rawValue: string,
  line: number
): void {
  assertValidEnvKey(key);

  state.count += 1;
  if (state.count > state.limits.maxVars) {
    throw parseError(
      `Too many variables (limit ${state.limits.maxVars}).`,
      'ENVIUM_PARSE_LIMIT_EXCEEDED',
      state,
      line
    );
  }

  const path = [...groupPath, key].join('.');
  handleDuplicate(state, path, line);

  const value = parseValue(stripInlineComment(rawValue).trim(), state, line);
  safeSet(group, key, value);
}

function parseAssignment(text: string, state: ParserState, line: number): { key: string; value: string } {
  const equals = text.indexOf('=');
  if (equals <= 0) {
    throw parseError("Expected 'KEY=value'.", 'ENVIUM_PARSE_INVALID_LINE', state, line);
  }

  const key = text.slice(0, equals).trim();
  assertValidEnvKey(key);

  if (key.length > state.limits.maxKeyLength) {
    throw parseError(
      `Key exceeds the maximum length of ${state.limits.maxKeyLength}.`,
      'ENVIUM_PARSE_LIMIT_EXCEEDED',
      state,
      line,
      key
    );
  }

  return { key, value: text.slice(equals + 1) };
}

export class Parser {
  /**
   * Parses grouped or flat `.env` content. Keys and group names are validated,
   * quotes must balance, duplicates follow `onDuplicate`, and every input is
   * bounded by `limits`.
   */
  static parse(envContent: string, options: ParseOptions = {}): ParseResult {
    const limits = resolveLimits(options.limits);
    const onDuplicate: DuplicatePolicy = options.onDuplicate ?? 'warn';
    const source = options.source ?? '';

    if (Buffer.byteLength(envContent, 'utf8') > limits.maxFileBytes) {
      throw new EnviumParseError(
        `File exceeds the maximum size of ${limits.maxFileBytes} bytes.`,
        'ENVIUM_PARSE_LIMIT_EXCEEDED'
      );
    }

    const metadata: ParseMetadata = { style: 'flat', groups: [] };
    const state: ParserState = {
      data: {},
      groups: metadata.groups,
      limits,
      onDuplicate,
      source,
      count: 0,
      seen: new Map(),
      style: 'flat',
    };

    if (options.logger) state.logger = options.logger;

    const content = envContent.replace(/^\uFEFF/, '');
    const lines = content.split(/\r?\n/);

    let currentGroup: EnvGroup = state.data;
    let currentGroupPath: string[] = [];

    for (let index = 0; index < lines.length; index += 1) {
      const rawLine = lines[index] ?? '';
      const line = index + 1;

      if (rawLine.length > limits.maxLineLength) {
        throw parseError(
          `Line exceeds the maximum length of ${limits.maxLineLength}.`,
          'ENVIUM_PARSE_LIMIT_EXCEEDED',
          state,
          line
        );
      }

      let text = rawLine.trim();
      if (!text || text.startsWith('#')) continue;

      if (CONTROL_CHARS_RE.test(text)) {
        throw parseError('Control characters are not allowed.', 'ENVIUM_PARSE_INVALID_LINE', state, line);
      }

      const closeMatch = text.match(GROUP_CLOSE_RE);
      if (closeMatch) {
        const name = (closeMatch[1] ?? closeMatch[2] ?? '').trim();
        assertValidGroupName(name);
        currentGroup = state.data;
        currentGroupPath = [];
        continue;
      }

      const inlineMatch = text.match(GROUP_INLINE_RE);
      if (inlineMatch) {
        const name = (inlineMatch[1] ?? '').trim();
        const assignment = (inlineMatch[2] ?? '').trim();

        if (limits.maxDepth < 1) {
          throw new EnviumConfigError('maxDepth must be at least 1.', 'ENVIUM_CONFIG_INVALID');
        }

        const group = ensureGroup(state, name, line);
        const { key, value } = parseAssignment(assignment, state, line);
        assign(state, group, [name], key, value, line);
        continue;
      }

      const openMatch = text.match(GROUP_OPEN_RE);
      if (openMatch) {
        const name = (openMatch[1] ?? '').trim();

        if (limits.maxDepth < 1) {
          throw new EnviumConfigError('maxDepth must be at least 1.', 'ENVIUM_CONFIG_INVALID');
        }

        currentGroup = ensureGroup(state, name, line);
        currentGroupPath = [name];
        continue;
      }

      // Support the common `export KEY=value` shell prefix.
      if (/^export\s+/i.test(text)) {
        text = text.replace(/^export\s+/i, '');
      }

      const { key, value } = parseAssignment(text, state, line);
      assign(state, currentGroup, currentGroupPath, key, value, line);
    }

    const hasRootValues = Object.keys(state.data).some(
      (key) => typeof state.data[key] !== 'object' || state.data[key] === null
    );

    metadata.style = state.style === 'grouped' && hasRootValues ? 'mixed' : state.style;

    return { data: state.data, metadata };
  }
}
