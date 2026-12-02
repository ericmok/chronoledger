/**
 * Client-Side Tag Selector & Full-Text Matcher
 *
 * Provides instantaneous (<1ms), offline-resilient filtering of in-memory notes
 * against Trilium-style tag selector expressions and fulltext search terms.
 * Uses the shared AST parser (`selectorParser.ts`), two-way alias equivalence
 * (`tagAliases.ts`), and prototype default hydration for parity with SQLite.
 */

import { parseTagTokens, type ParsedTagToken } from './tagParser.ts';
import { CORE_TAG_PROTOTYPES, type TagTypeDefinition } from './tagPrototypes.ts';
import { doesTagMatchQuery, getCanonicalTagName } from './tagAliases.ts';
import {
  parseSelectorExpression,
  type SelectorCondition,
  type SelectorTagTerm,
  type SelectorTerm as AstSelectorTerm,
} from './selectorParser.ts';

export interface SelectorTerm {
  tag: string;
  isWildcard: boolean;
  isNegated: boolean;
  conditions: Array<{
    key?: string;
    op: string;
    val: string | number;
    isPresence?: boolean;
    isPositional?: boolean;
  }>;
}

export interface TagDefinitionLike {
  tag: string;
  color: string;
  notable: boolean | number;
  gutterPriority: number;
  defaultStatus?: string;
}

/**
 * Legacy helper returning flattened terms and plain text words for simple conjunctions.
 * Retained for compatibility; internal matching uses full DNF branches from `parseSelectorExpression`.
 */
export function parseClientSelector(selector: string): { terms: SelectorTerm[]; plainText: string } {
  const trimmed = selector.trim();
  if (!trimmed) return { terms: [], plainText: '' };

  const branches = parseSelectorExpression(trimmed, {
    maxLength: 0,
    maxTerms: 0,
    bareWordsAsTags: false,
  });

  const terms: SelectorTerm[] = [];
  const plainWords: string[] = [];

  for (const branch of branches) {
    for (const item of branch) {
      if (item.kind === 'text') {
        plainWords.push(item.value.toLowerCase());
      } else {
        terms.push({
          tag: item.tag,
          isWildcard: item.isWildcardTag,
          isNegated: item.isNegated,
          conditions: item.conditions.map((c) => ({
            key: c.key,
            op: c.op || '=',
            val: c.value,
            isPresence: c.type === 'presence',
            isPositional: c.type === 'pos',
          })),
        });
      }
    }
  }

  return { terms, plainText: plainWords.join(' ') };
}

/**
 * Resolves a parsed tag token's effective attributes by merging prototype defaults
 * (with canonical alias fallback) and resolution status (`status=done`), mirroring
 * `server/tagIndexer.js`.
 */
function getEffectiveAttributes(
  token: ParsedTagToken,
  userDefinitions?: Record<string, TagDefinitionLike | TagTypeDefinition>
): Record<string, string | number | boolean> {
  const cleanTag = token.tag.toLowerCase();
  const canonical = getCanonicalTagName(cleanTag);

  const proto: TagDefinitionLike | TagTypeDefinition =
    (userDefinitions && userDefinitions[cleanTag]) ||
    CORE_TAG_PROTOTYPES[cleanTag] ||
    (canonical && userDefinitions && userDefinitions[canonical]) ||
    (canonical && CORE_TAG_PROTOTYPES[canonical]) ||
    CORE_TAG_PROTOTYPES.custom;

  const protoNotable = proto.notable === 1 || proto.notable === true;
  const merged: Record<string, string | number | boolean> = {
    color: proto.color,
    notable: protoNotable,
    priority: proto.gutterPriority,
  };

  if (proto.defaultStatus) {
    merged.status = proto.defaultStatus;
  }

  for (const [k, v] of Object.entries(token.attributes)) {
    merged[k.toLowerCase()] = v;
  }

  if (token.isResolved && token.attributes.status === undefined) {
    merged.status = 'done';
  }

  return merged;
}

/**
 * Evaluates whether a note matches a Trilium-style selector and optional plain-text query.
 */
export function matchesSelector(
  content: string,
  isStruck: boolean,
  selector: string,
  userDefinitions?: Record<string, TagDefinitionLike | TagTypeDefinition>
): boolean {
  if (!selector || !selector.trim()) return true;

  let branches: AstSelectorTerm[][];
  try {
    branches = parseSelectorExpression(selector, {
      maxLength: 0,
      maxTerms: 0,
      bareWordsAsTags: false,
    });
  } catch {
    return false;
  }

  if (branches.length === 0) {
    return true;
  }

  const lowerContent = (content || '').toLowerCase();
  let cachedTokens: ParsedTagToken[] | null = null;
  const getTokens = () => {
    if (!cachedTokens) {
      cachedTokens = parseTagTokens(content || '', isStruck).filter((t) => !t.isEscaped);
    }
    return cachedTokens;
  };

  // Disjunctive Normal Form: true if ANY OR-branch matches all of its AND-terms
  return branches.some((branch) =>
    branch.every((term) => {
      if (term.kind === 'text') {
        return lowerContent.includes(term.value.toLowerCase());
      }
      return evaluateTagTerm(term, getTokens(), userDefinitions);
    })
  );
}

function evaluateTagTerm(
  term: SelectorTagTerm,
  tokens: ParsedTagToken[],
  userDefinitions?: Record<string, TagDefinitionLike | TagTypeDefinition>
): boolean {
  let termMatched = false;

  if (term.isWildcardTag) {
    if (term.conditions.length === 0) {
      termMatched = tokens.length > 0;
    } else {
      termMatched = tokens.some((token) =>
        matchesAllConditions(token, term.conditions, userDefinitions)
      );
    }
  } else {
    const matchingTokens = tokens.filter((t) => doesTagMatchQuery(t.tag, term.tag));
    if (matchingTokens.length > 0) {
      if (term.conditions.length === 0) {
        termMatched = true;
      } else {
        termMatched = matchingTokens.some((token) =>
          matchesAllConditions(token, term.conditions, userDefinitions)
        );
      }
    }
  }

  return term.isNegated ? !termMatched : termMatched;
}

function matchesAllConditions(
  token: ParsedTagToken,
  conditions: SelectorCondition[],
  userDefinitions?: Record<string, TagDefinitionLike | TagTypeDefinition>
): boolean {
  const effectiveAttrs = getEffectiveAttributes(token, userDefinitions);
  const posVals = (token.positionalValues || []).map((v) => v.toLowerCase());

  for (const cond of conditions) {
    if (cond.type === 'pos') {
      const target = String(cond.value).toLowerCase();
      const hasPos = posVals.includes(target);
      const hasBoolAttr = effectiveAttrs[target] === true || String(effectiveAttrs[target]).toLowerCase() === 'true';
      if (!hasPos && !hasBoolAttr) return false;
      continue;
    }

    if (cond.type === 'presence') {
      if (!cond.key) return false;
      const hasAttr = effectiveAttrs[cond.key] !== undefined;
      const hasRel = (token.relations || []).some((r) => r.key === cond.key);
      if (!hasAttr && !hasRel) return false;
      continue;
    }

    if (!cond.key) return false;

    const attrVal = effectiveAttrs[cond.key];
    if (attrVal === undefined) {
      // Check relational references (e.g. ref=n1)
      const rel = (token.relations || []).find((r) => r.key === cond.key);
      if (rel) {
        const relMatch = rel.targetNoteId.toLowerCase() === String(cond.value).toLowerCase();
        if (cond.op === '!=' && !relMatch) continue;
        if (cond.op === '=' && relMatch) continue;
      }
      return false;
    }

    if (cond.type === 'num' || (typeof cond.value === 'number' && typeof attrVal === 'number')) {
      const numAttr = Number(attrVal);
      const numTarget = Number(cond.value);
      if (isNaN(numAttr) || isNaN(numTarget)) return false;

      if (cond.op === '<=' && !(numAttr <= numTarget)) return false;
      if (cond.op === '>=' && !(numAttr >= numTarget)) return false;
      if (cond.op === '<' && !(numAttr < numTarget)) return false;
      if (cond.op === '>' && !(numAttr > numTarget)) return false;
      if (cond.op === '!=' && !(numAttr !== numTarget)) return false;
      if (cond.op === '=' && !(numAttr === numTarget)) return false;
    } else {
      const sVal = String(attrVal).toLowerCase();
      const target = String(cond.value).toLowerCase();
      if (cond.op === '!=' && sVal === target) return false;
      if (cond.op === '=' && sVal !== target) return false;
      if (['<', '>', '<=', '>='].includes(cond.op || '')) return false;
    }
  }

  return true;
}
