/**
 * Shared Tag Selector AST Parser & Filter Serialization Engine
 *
 * Parses Trilium-style tag selector expressions into Disjunctive Normal Form
 * (OR branches of AND terms) shared by both client-side filtering/matching and
 * the server-side SQLite selector compiler.
 */

export type SelectorOperator = '<=' | '>=' | '!=' | '=' | '<' | '>';

export interface SelectorCondition {
  type: 'presence' | 'num' | 'kv' | 'pos';
  key?: string;
  op?: SelectorOperator;
  value: string | number;
}

export interface SelectorTagTerm {
  kind: 'tag';
  raw: string;
  isNegated: boolean;
  tag: string;
  isWildcardTag: boolean;
  conditions: SelectorCondition[];
}

export interface SelectorTextTerm {
  kind: 'text';
  raw: string;
  value: string;
}

export type SelectorTerm = SelectorTagTerm | SelectorTextTerm;

export interface ParseSelectorOptions {
  /** Maximum query length before throwing (0 disables). */
  maxLength?: number;
  /** Maximum total term count before throwing (0 disables). */
  maxTerms?: number;
  /**
   * When true, bare unquoted identifiers without `@` (e.g. `todo`) are treated as tag names
   * for backward compatibility with `/api/notes/search?selector=todo`.
   * When false (default for UI search/filter), bare words are parsed as plain-text search terms.
   */
  bareWordsAsTags?: boolean;
}

export const DEFAULT_MAX_SELECTOR_LENGTH = 1000;
export const DEFAULT_MAX_SELECTOR_TERMS = 50;

const VALID_OPERATORS: readonly SelectorOperator[] = ['<=', '>=', '!=', '=', '<', '>'];
const TAG_BODY_PATTERN = /^(\*|[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF-]+(?:[:.-][a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF-]+)*)$/;

/**
 * Strips enclosing single or double quotes and unescapes backslash-escaped quotes.
 */
export function unquoteSelectorValue(str: string): string {
  if (!str) return '';
  let s = str.trim();
  if (
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
  ) {
    s = s.slice(1, -1);
  }
  return s.replace(/\\(["'\\])/g, '$1');
}

/**
 * Splits a string by a single-character delimiter while respecting quotes and optional brackets.
 */
function splitBracketItems(input: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quoteChar = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '\\' && i + 1 < input.length) {
      current += ch + input[i + 1];
      i++;
      continue;
    }
    if ((ch === '"' || ch === "'") && !quoteChar) {
      quoteChar = ch;
      current += ch;
      continue;
    }
    if (ch === quoteChar) {
      quoteChar = '';
      current += ch;
      continue;
    }
    if (!quoteChar && ch === ',') {
      if (current.trim()) parts.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/**
 * Finds the first comparison operator outside quoted substrings.
 */
function findOperatorOutsideQuotes(item: string): { op: SelectorOperator; index: number } | null {
  let quoteChar = '';
  for (let i = 0; i < item.length; i++) {
    const ch = item[i];
    if (ch === '\\' && i + 1 < item.length) {
      i++;
      continue;
    }
    if ((ch === '"' || ch === "'") && !quoteChar) {
      quoteChar = ch;
      continue;
    }
    if (ch === quoteChar) {
      quoteChar = '';
      continue;
    }
    if (!quoteChar) {
      for (const op of VALID_OPERATORS) {
        if (i > 0 && item.startsWith(op, i)) {
          return { op, index: i };
        }
      }
    }
  }
  return null;
}

/**
 * Parses the interior of `[...]` bracket conditions (e.g. `status=wip, priority<=2, web`).
 */
export function parseSelectorBracketConditions(bracketStr: string): SelectorCondition[] {
  if (!bracketStr || !bracketStr.trim()) return [];

  const rawConditions = splitBracketItems(bracketStr);
  const conditions: SelectorCondition[] = [];

  for (const item of rawConditions) {
    const found = findOperatorOutsideQuotes(item);
    if (found) {
      const key = item.slice(0, found.index).trim().toLowerCase();
      const rawVal = item.slice(found.index + found.op.length).trim();
      const val = unquoteSelectorValue(rawVal);

      if (!key) continue;

      if (val === '*') {
        conditions.push({ type: 'presence', key, value: '*' });
      } else {
        const isNum = !isNaN(Number(val)) && val !== '';
        conditions.push({
          type: isNum && ['<', '>', '<=', '>='].includes(found.op) ? 'num' : 'kv',
          key,
          op: found.op,
          value: isNum ? Number(val) : val,
        });
      }
    } else {
      const val = unquoteSelectorValue(item);
      if (val) {
        conditions.push({ type: 'pos', value: val });
      }
    }
  }

  return conditions;
}

interface RawToken {
  type: 'or' | 'and' | 'not' | 'quoted' | 'atom';
  value: string;
}

/**
 * Lexes selector input into discrete tokens while preserving `[...]` brackets
 * (including spaces and quoted strings inside brackets) and top-level quoted phrases.
 */
function tokenizeSelectorInput(input: string): RawToken[] {
  const tokens: RawToken[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    // Skip whitespace
    while (i < len && /\s/.test(input[i])) i++;
    if (i >= len) break;

    const ch = input[i];

    // Top-level disjunction / conjunction delimiters
    if (ch === ';') {
      tokens.push({ type: 'or', value: ';' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'and', value: ',' });
      i++;
      continue;
    }

    // Top-level quoted text phrase
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let buf = '';
      while (j < len) {
        if (input[j] === '\\' && j + 1 < len) {
          buf += input[j + 1];
          j += 2;
          continue;
        }
        if (input[j] === quote) {
          j++;
          break;
        }
        buf += input[j];
        j++;
      }
      if (buf.trim()) {
        tokens.push({ type: 'quoted', value: buf.trim() });
      }
      i = j;
      continue;
    }

    // Read a non-whitespace atom, extending across any matched `[...]` bracket block
    const start = i;
    let inBracket = false;
    let bracketQuote = '';

    while (i < len) {
      const c = input[i];
      if (inBracket) {
        if (c === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if ((c === '"' || c === "'") && !bracketQuote) {
          bracketQuote = c;
          i++;
          continue;
        }
        if (c === bracketQuote) {
          bracketQuote = '';
          i++;
          continue;
        }
        if (c === ']' && !bracketQuote) {
          inBracket = false;
          i++;
          // Stop after closing the tag's bracket so adjacent tokens stay separate
          break;
        }
        i++;
      } else {
        if (/\s/.test(c) || c === ';' || c === ',') {
          break;
        }
        if (c === '[') {
          // Only enter bracket mode if this atom looks like a tag prefix (`@foo[`, `!@foo[`, or bare `foo[`)
          // and has a matching closing `]` ahead; otherwise leave unclosed `[` as literal boundary.
          const aheadClose = findMatchingBracketClose(input, i);
          if (aheadClose !== -1) {
            inBracket = true;
            i++;
            continue;
          }
        }
        i++;
      }
    }

    const atom = input.slice(start, i);
    if (!atom) {
      i++;
      continue;
    }

    const upper = atom.toUpperCase();
    if (upper === 'OR') {
      tokens.push({ type: 'or', value: atom });
    } else if (upper === 'AND') {
      tokens.push({ type: 'and', value: atom });
    } else if (upper === 'NOT') {
      tokens.push({ type: 'not', value: atom });
    } else {
      tokens.push({ type: 'atom', value: atom });
    }
  }

  return tokens;
}

/**
 * Scans forward from an opening `[` at `openIdx` to find its matching unquoted `]`, or `-1`.
 */
function findMatchingBracketClose(str: string, openIdx: number): number {
  let quoteChar = '';
  for (let i = openIdx + 1; i < str.length; i++) {
    const ch = str[i];
    if (ch === '\\' && i + 1 < str.length) {
      i++;
      continue;
    }
    if ((ch === '"' || ch === "'") && !quoteChar) {
      quoteChar = ch;
      continue;
    }
    if (ch === quoteChar) {
      quoteChar = '';
      continue;
    }
    if (!quoteChar && ch === ']') {
      return i;
    }
    if (!quoteChar && (ch === '\r' || ch === '\n')) {
      return -1;
    }
  }
  return -1;
}

/**
 * Parses a single tag atom (e.g. `@link`, `!@todo[status=wip]`, `@4:00pm`).
 * Returns null if the atom is not a valid tag selector.
 */
function tryParseTagAtom(atom: string, allowBareWord: boolean): SelectorTagTerm | null {
  let s = atom.trim();
  if (!s) return null;

  let isNegated = false;
  if (s.startsWith('!')) {
    isNegated = true;
    s = s.slice(1).trim();
  }

  const hasAt = s.startsWith('@');
  if (!hasAt && !allowBareWord) {
    return null;
  }
  if (hasAt) {
    s = s.slice(1);
  }

  const bracketIdx = s.indexOf('[');
  let tagPart = s;
  let bracketContent: string | undefined;

  if (bracketIdx !== -1) {
    if (s.endsWith(']')) {
      tagPart = s.slice(0, bracketIdx);
      bracketContent = s.slice(bracketIdx + 1, -1);
    } else {
      // Malformed unclosed bracket (e.g. `@todo[[[status=wip`): fall back to base tag
      tagPart = s.slice(0, bracketIdx);
      bracketContent = undefined;
    }
  }

  if (!TAG_BODY_PATTERN.test(tagPart)) {
    return null;
  }

  const tag = tagPart.toLowerCase();
  const conditions = bracketContent !== undefined ? parseSelectorBracketConditions(bracketContent) : [];

  return {
    kind: 'tag',
    raw: atom.trim(),
    isNegated,
    tag,
    isWildcardTag: tag === '*',
    conditions,
  };
}

/**
 * Parses a selector query string into Disjunctive Normal Form (OR branches of AND terms).
 */
export function parseSelectorExpression(
  selectorStr: string,
  options: ParseSelectorOptions = {}
): SelectorTerm[][] {
  if (typeof selectorStr !== 'string') return [];
  const trimmed = selectorStr.trim();
  if (!trimmed) return [];

  const maxLength = options.maxLength ?? DEFAULT_MAX_SELECTOR_LENGTH;
  const maxTerms = options.maxTerms ?? DEFAULT_MAX_SELECTOR_TERMS;
  const bareWordsAsTags = options.bareWordsAsTags ?? false;

  if (maxLength > 0 && trimmed.length > maxLength) {
    throw new Error(`Selector query exceeds maximum allowed length of ${maxLength} characters`);
  }

  const rawTokens = tokenizeSelectorInput(trimmed);
  const branches: SelectorTerm[][] = [];
  let currentBranch: SelectorTerm[] = [];
  let pendingNot = false;
  let totalTerms = 0;

  const pushTerm = (term: SelectorTerm) => {
    totalTerms++;
    if (maxTerms > 0 && totalTerms > maxTerms) {
      throw new Error(`Selector query exceeds maximum allowed complexity limit of ${maxTerms} terms`);
    }
    currentBranch.push(term);
  };

  for (let idx = 0; idx < rawTokens.length; idx++) {
    const tok = rawTokens[idx];
    if (tok.type === 'or') {
      pendingNot = false;
      if (currentBranch.length > 0) {
        branches.push(currentBranch);
        currentBranch = [];
      }
      continue;
    }
    if (tok.type === 'and') {
      continue;
    }
    if (tok.type === 'not') {
      const nextTok = rawTokens[idx + 1];
      const nextIsTag =
        nextTok &&
        nextTok.type === 'atom' &&
        tryParseTagAtom(nextTok.value, bareWordsAsTags) !== null;
      if (nextIsTag) {
        pendingNot = !pendingNot;
        continue;
      }
      if (!bareWordsAsTags) {
        pushTerm({
          kind: 'text',
          raw: tok.value,
          value: tok.value,
        });
      }
      continue;
    }

    if (tok.type === 'quoted') {
      pendingNot = false;
      pushTerm({
        kind: 'text',
        raw: `"${tok.value}"`,
        value: tok.value,
      });
      continue;
    }

    // tok.type === 'atom'
    const tagTerm = tryParseTagAtom(tok.value, bareWordsAsTags);
    if (tagTerm) {
      if (pendingNot) {
        tagTerm.isNegated = !tagTerm.isNegated;
        tagTerm.raw = tagTerm.isNegated
          ? `!${tagTerm.raw.replace(/^!/, '')}`
          : tagTerm.raw.replace(/^!/, '');
        pendingNot = false;
      }
      pushTerm(tagTerm);
    } else {
      pendingNot = false;
      if (!bareWordsAsTags) {
        pushTerm({
          kind: 'text',
          raw: tok.value,
          value: tok.value,
        });
      }
    }
  }

  if (currentBranch.length > 0) {
    branches.push(currentBranch);
  }

  return branches;
}

/**
 * Formats a single SelectorTerm back into canonical selector syntax.
 */
export function formatSelectorTerm(term: SelectorTerm): string {
  if (term.kind === 'text') {
    return /\s/.test(term.value) ? `"${term.value}"` : term.value;
  }

  let base = term.isNegated ? `!@${term.tag}` : `@${term.tag}`;
  if (term.conditions.length > 0) {
    const condStrs = term.conditions.map((cond) => {
      if (cond.type === 'pos') {
        const s = String(cond.value);
        return /[\s,]/.test(s) ? `"${s}"` : s;
      }
      if (cond.type === 'presence') {
        return `${cond.key}=*`;
      }
      const s = String(cond.value);
      const formattedVal = typeof cond.value === 'string' && /[\s,"'#]/.test(s) && !/^".*"$/.test(s)
        ? `"${s}"`
        : s;
      return `${cond.key}${cond.op || '='}${formattedVal}`;
    });
    base += `[${condStrs.join(', ')}]`;
  }
  return base;
}

/**
 * Decomposes a selector string for Filter Bar UI chips.
 * - If the query is a single conjunction (no OR branches), returns `{ isCompoundOr: false, terms }`.
 * - If the query contains multiple OR branches, returns `{ isCompoundOr: true, terms: [] }`.
 */
export function decomposeFilterExpression(selectorStr: string): {
  isCompoundOr: boolean;
  terms: SelectorTerm[];
} {
  try {
    const branches = parseSelectorExpression(selectorStr, {
      maxLength: 0,
      maxTerms: 0,
      bareWordsAsTags: false,
    });
    if (branches.length <= 1) {
      return {
        isCompoundOr: false,
        terms: branches[0] || [],
      };
    }
    return {
      isCompoundOr: true,
      terms: [],
    };
  } catch {
    return { isCompoundOr: false, terms: [] };
  }
}

/**
 * Serializes a list of conjunction SelectorTerms back into a clean filter string.
 */
export function serializeConjunctionTerms(terms: SelectorTerm[]): string {
  return terms.map(formatSelectorTerm).join(' ').trim();
}
