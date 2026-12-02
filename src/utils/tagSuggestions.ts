/**
 * Shared Tag Selector Autocomplete & Observed Tag Indexer
 *
 * Extracts observed tag names and bracket attribute values across all notes
 * (day, week, month) and merges them with user tag definitions and core
 * prototypes to power instant autocomplete in both the Filter Bar and Command Palette.
 */

import { parseTagTokens } from './tagParser.ts';
import { CORE_TAG_PROTOTYPES, getTagPrototype } from './tagPrototypes.ts';
import { TAG_ALIAS_GROUPS } from './tagAliases.ts';
import type { UserTagDefinition } from '../services/tagService.ts';

export interface ObservedTagStats {
  tags: string[];
  valuesByTag: Map<string, string[]>;
  keysByTag: Map<string, string[]>;
}

export interface SelectorSuggestion {
  type: 'tag' | 'attr';
  label: string;
  insertText: string;
  description: string;
  color: string;
}

/**
 * Scans notes across all horizons to collect observed tags and bracket values.
 */
export function collectObservedTags(
  notesList: Array<{ content: string; isStruck?: boolean }>
): ObservedTagStats {
  const tagCounts = new Map<string, number>();
  const valuesMap = new Map<string, Map<string, number>>();
  const keysMap = new Map<string, Map<string, number>>();

  for (const n of notesList) {
    if (!n.content) continue;
    const tokens = parseTagTokens(n.content, Boolean(n.isStruck));
    for (const tok of tokens) {
      if (tok.isEscaped) continue;
      const tag = tok.tag.toLowerCase();
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);

      for (const posVal of tok.positionalValues || []) {
        if (!valuesMap.has(tag)) valuesMap.set(tag, new Map());
        const m = valuesMap.get(tag)!;
        m.set(posVal, (m.get(posVal) || 0) + 1);
      }

      for (const [k, v] of Object.entries(tok.attributes || {})) {
        const cleanK = k.toLowerCase();
        if (tok.positionalValues.some((p) => p.toLowerCase() === cleanK)) continue;
        if (!keysMap.has(tag)) keysMap.set(tag, new Map());
        const km = keysMap.get(tag)!;
        const formatted = `${cleanK}=${typeof v === 'string' && /[\s,]/.test(v) ? `"${v}"` : v}`;
        km.set(formatted, (km.get(formatted) || 0) + 1);
      }
    }
  }

  const tags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t]) => t);

  const valuesByTag = new Map<string, string[]>();
  for (const [tag, counts] of valuesMap.entries()) {
    valuesByTag.set(
      tag,
      Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([val]) => val)
    );
  }

  const keysByTag = new Map<string, string[]>();
  for (const [tag, counts] of keysMap.entries()) {
    keysByTag.set(
      tag,
      Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([kv]) => kv)
    );
  }

  return { tags, valuesByTag, keysByTag };
}

const STANDARD_ATTRIBUTE_SUGGESTIONS: ReadonlyArray<{ label: string; desc: string }> = [
  { label: 'status=wip', desc: 'In-progress status' },
  { label: 'status=done', desc: 'Completed status' },
  { label: 'status=open', desc: 'Open actionable' },
  { label: 'priority<=2', desc: 'High priority numerical filter' },
  { label: 'priority=1', desc: 'Priority level 1' },
  { label: 'ref=*', desc: 'Any relational backlink' },
  { label: 'notable=true', desc: 'Notable date gutter dot' },
];

/**
 * Generates contextual selector suggestions for the active trailing word in a query input.
 */
export function getSelectorAutocompleteSuggestions(
  query: string,
  definitions: Record<string, UserTagDefinition>,
  observed: ObservedTagStats
): SelectorSuggestion[] {
  if (!query) return [];

  // Extract trailing token (preserving spaces inside an open `[...`)
  const bracketOpenMatch = /(?:^|\s)(!?@(?:\*|[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF-]+(?:[:.-][a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF-]+)*)\[[^\]]*)$/.exec(
    query
  );

  if (bracketOpenMatch) {
    const token = bracketOpenMatch[1];
    const clean = token.startsWith('!') ? token.slice(1) : token;
    const bracketIdx = clean.indexOf('[');
    const tagName = clean.slice(1, bracketIdx).toLowerCase();
    const inside = clean.slice(bracketIdx + 1);
    const currentPart = (inside.split(',').pop() || '').trim().toLowerCase();

    const suggestions: SelectorSuggestion[] = [];
    const seen = new Set<string>();
    const protoColor = getTagPrototype(tagName, definitions).color;

    // 1. Observed positional values for this tag (e.g. @project[web], @link[reddit])
    for (const val of observed.valuesByTag.get(tagName) || []) {
      const insertText = /[\s,]/.test(val) ? `"${val}"` : val;
      if (currentPart && !val.toLowerCase().includes(currentPart)) continue;
      if (seen.has(insertText.toLowerCase())) continue;
      seen.add(insertText.toLowerCase());
      suggestions.push({
        type: 'attr',
        label: insertText,
        insertText,
        description: `Used in @${tagName}`,
        color: protoColor,
      });
    }

    // 2. Observed key=val pairs for this tag
    for (const kv of observed.keysByTag.get(tagName) || []) {
      if (currentPart && !kv.toLowerCase().includes(currentPart)) continue;
      if (seen.has(kv.toLowerCase())) continue;
      seen.add(kv.toLowerCase());
      suggestions.push({
        type: 'attr',
        label: kv,
        insertText: kv,
        description: `Used in @${tagName}`,
        color: protoColor,
      });
    }

    // 3. Standard prototype attributes
    for (const std of STANDARD_ATTRIBUTE_SUGGESTIONS) {
      if (currentPart && !std.label.toLowerCase().includes(currentPart)) continue;
      if (seen.has(std.label.toLowerCase())) continue;
      seen.add(std.label.toLowerCase());
      suggestions.push({
        type: 'attr',
        label: std.label,
        insertText: std.label,
        description: std.desc,
        color: '#6F7880',
      });
    }

    return suggestions.slice(0, 12);
  }

  // Standard `@tag` or `!@tag` prefix completion
  const lastWord = query.split(/\s+/).pop() || '';
  const isNegated = lastWord.startsWith('!@') || lastWord === '!';
  const isTagPrefix = lastWord.startsWith('@') || lastWord.startsWith('!@') || lastWord === '!';
  if (!isTagPrefix || lastWord.includes('[')) {
    return [];
  }

  const prefix = isNegated ? '!@' : '@';
  const partialTag = lastWord.replace(/^!?@?/, '').toLowerCase();

  const seen = new Set<string>();
  const results: SelectorSuggestion[] = [];

  const pushTag = (tag: string, desc: string, color: string) => {
    const clean = tag.toLowerCase();
    if (!clean || clean === 'custom' || seen.has(clean)) return;
    if (partialTag && !clean.includes(partialTag)) return;
    seen.add(clean);
    results.push({
      type: 'tag',
      label: `${prefix}${clean}`,
      insertText: `${prefix}${clean}`,
      description: desc,
      color,
    });
  };

  // 1. Observed tags from user notes (surfaces custom tags like @project first)
  for (const tag of observed.tags) {
    const proto = getTagPrototype(tag, definitions);
    const aliasHint = TAG_ALIAS_GROUPS[tag]
      ? `Includes ${TAG_ALIAS_GROUPS[tag].filter((a) => a !== tag).map((a) => `@${a}`).join(', ')}`
      : 'Used in notes';
    pushTag(tag, isNegated ? `Exclude ${aliasHint.toLowerCase()}` : aliasHint, proto.color);
  }

  // 2. Defined user tags & core prototypes
  for (const def of Object.values(definitions)) {
    if (def.tag === 'custom') continue;
    const desc = def.isCore ? 'Core tag' : 'Custom tag';
    pushTag(def.tag, isNegated ? `Exclude @${def.tag}` : desc, def.color);
  }

  for (const proto of Object.values(CORE_TAG_PROTOTYPES)) {
    if (proto.tag === 'custom') continue;
    pushTag(proto.tag, isNegated ? `Exclude @${proto.tag}` : 'Core tag', proto.color);
  }

  return results.slice(0, 14);
}

/**
 * Applies a selected suggestion onto the current query input without duplicating
 * prefix/bracket logic across components.
 */
export function applySelectorSuggestion(
  query: string,
  suggestion: SelectorSuggestion
): string {
  if (suggestion.type === 'tag') {
    const replaced = query.replace(/(^|\s)(!?@?[^\s[]*)$/, `$1${suggestion.insertText}`);
    return replaced === query ? `${query}${suggestion.insertText}` : replaced;
  }

  // Attribute / positional value inside open `[...`
  const match = /^(.*?)((?:^|\s)!?@(?:\*|[a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF-]+(?:[:.-][a-zA-Z0-9_\u00C0-\u024F\u1E00-\u1EFF-]+)*)\[)([^\]]*)$/.exec(
    query
  );
  if (!match) {
    return `${query}${suggestion.insertText}`;
  }

  const beforeToken = match[1];
  const tagWithOpenBracket = match[2];
  const inside = match[3];
  const lastCommaIdx = inside.lastIndexOf(',');

  if (lastCommaIdx === -1) {
    return `${beforeToken}${tagWithOpenBracket}${suggestion.insertText}]`;
  }

  const keptPrefix = inside.slice(0, lastCommaIdx + 1).trimEnd();
  return `${beforeToken}${tagWithOpenBracket}${keptPrefix} ${suggestion.insertText}]`;
}

