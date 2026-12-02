/**
 * Shared Canonical Tag Aliases & Clock-Time Helpers
 *
 * Pure, dependency-free module safe for both browser (Vite) and Node.js backend
 * imports. Serves as the single source of truth for two-way alias resolution
 * across UI badge styling, SQLite attribute indexing, and tag selector queries.
 */

export const TAG_ALIAS_GROUPS: Readonly<Record<string, readonly string[]>> = {
  important: ['important', 'urgent', 'star', 'key'],
  wait: ['wait', 'await', 'waiting', 'blocked', 'pending'],
  celebrate: ['celebrate', 'success', 'happy', 'birthday', 'party', 'fun', 'joy', 'milestone', 'cheers'],
  explore: ['explore', 'idea', 'question', 'unknown', 'research', 'brainstorm'],
  thought: ['thought', 'revelation', 'insight', 'reflection', 'note'],
  todo: ['todo', 'task', 'action'],
  time: ['time', 'event', 'sched', 'schedule'],
  failed: ['failed', 'fail', 'failure', 'rejected', 'unsuccessful', 'missed'],
  skipped: ['skipped', 'postponed', 'dropped', 'canceled'],
  link: ['link', 'url', 'href'],
};

const ALIAS_TO_CANONICAL = new Map<string, string>();
for (const [canonical, members] of Object.entries(TAG_ALIAS_GROUPS)) {
  for (const member of members) {
    ALIAS_TO_CANONICAL.set(member, canonical);
  }
}

const CLOCK_TIME_TAG_REGEX =
  /^(\d{1,2}:\d{2}(?:am|pm)?|\d{1,2}(?:am|pm))(?:-(?:\d{1,2}:\d{2}(?:am|pm)?|\d{1,2}(?:am|pm)))?$/i;

/**
 * Returns true if a tag string represents a clock time (e.g. "4:00pm", "4pm", "14:30", "2:00pm-3:30pm").
 */
export function isTimeTagString(tag: string): boolean {
  const clean = (tag || '').trim().toLowerCase();
  if (!clean) return false;
  return CLOCK_TIME_TAG_REGEX.test(clean);
}

/**
 * Resolves any tag or alias (or clock time string) to its canonical prototype tag name.
 */
export function getCanonicalTagName(tag: string): string {
  const normalized = (tag || '').toLowerCase().trim();
  if (!normalized) return '';
  if (isTimeTagString(normalized)) return 'time';
  return ALIAS_TO_CANONICAL.get(normalized) || normalized;
}

export interface TagAliasExpansion {
  canonical: string;
  tags: string[];
  includesClockTimes: boolean;
}

/**
 * Expands a query tag into its two-way alias equivalence group.
 * - Querying `@link` or `@href` expands to `['link', 'url', 'href']`.
 * - Querying `@time` or `@event` expands to `['time', 'event', 'sched', 'schedule']` plus clock tags.
 * - Querying a specific clock tag like `@4:00pm` matches only `@4:00pm`.
 */
export function getTagAliasGroup(tag: string): TagAliasExpansion {
  const normalized = (tag || '').toLowerCase().trim();
  if (!normalized) {
    return { canonical: '', tags: [], includesClockTimes: false };
  }

  if (isTimeTagString(normalized)) {
    return {
      canonical: 'time',
      tags: [normalized],
      includesClockTimes: false,
    };
  }

  const canonical = ALIAS_TO_CANONICAL.get(normalized) || normalized;
  const group = TAG_ALIAS_GROUPS[canonical];
  if (!group) {
    return {
      canonical,
      tags: [normalized],
      includesClockTimes: false,
    };
  }

  return {
    canonical,
    tags: [...group],
    includesClockTimes: canonical === 'time',
  };
}

/**
 * Returns true if a note's tag matches a selector term's tag using two-way alias equivalence.
 */
export function doesTagMatchQuery(noteTag: string, queryTag: string): boolean {
  const cleanNoteTag = (noteTag || '').toLowerCase().trim();
  const cleanQueryTag = (queryTag || '').toLowerCase().trim();
  if (!cleanNoteTag || !cleanQueryTag) return false;
  if (cleanNoteTag === cleanQueryTag) return true;

  const expansion = getTagAliasGroup(cleanQueryTag);
  if (expansion.tags.includes(cleanNoteTag)) return true;
  if (expansion.includesClockTimes && isTimeTagString(cleanNoteTag)) return true;
  return false;
}
