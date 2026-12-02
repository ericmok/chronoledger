/**
 * Tag Selector Query Compiler & Execution Engine
 *
 * Compiles Trilium-style structured tag selector expressions into single-pass,
 * parameterized SQLite set queries using INTERSECT, UNION, and EXCEPT against
 * the `note_attributes` sidecar table and `notes` table.
 *
 * Shares the pure AST parser (`selectorParser.ts`) and two-way alias registry
 * (`tagAliases.ts`) with the client matcher for exact cross-layer parity.
 */

import { formatUnifiedNote } from './db.js';
import {
  parseSelectorExpression,
  DEFAULT_MAX_SELECTOR_LENGTH,
  DEFAULT_MAX_SELECTOR_TERMS,
} from '../src/utils/selectorParser.ts';
import { getTagAliasGroup } from '../src/utils/tagAliases.ts';

const RELATION_KEYS = new Set(['ref', 'target', 'by', 'blocker', 'link']);

// Matches clock time tags such as 4:00pm, 4pm, 14:30, 9am, 2:00pm-3:30pm in SQLite
const SQLITE_TIME_TAG_CLAUSE = `(
  LOWER(tag_name) GLOB '[0-9]am' OR
  LOWER(tag_name) GLOB '[0-9][0-9]am' OR
  LOWER(tag_name) GLOB '[0-9]pm' OR
  LOWER(tag_name) GLOB '[0-9][0-9]pm' OR
  LOWER(tag_name) GLOB '[0-9]:[0-9][0-9]*' OR
  LOWER(tag_name) GLOB '[0-9][0-9]:[0-9][0-9]*' OR
  LOWER(tag_name) GLOB '[0-9]am-*' OR
  LOWER(tag_name) GLOB '[0-9][0-9]am-*' OR
  LOWER(tag_name) GLOB '[0-9]pm-*' OR
  LOWER(tag_name) GLOB '[0-9][0-9]pm-*'
)`;

/**
 * Tokenizes a selector into Disjunctive Normal Form (OR branches of AND terms).
 */
export function parseSelectorToAst(selectorStr) {
  return parseSelectorExpression(selectorStr, {
    maxLength: DEFAULT_MAX_SELECTOR_LENGTH,
    maxTerms: DEFAULT_MAX_SELECTOR_TERMS,
    bareWordsAsTags: true,
  });
}

/**
 * Builds the tag-name SQL predicate + params using two-way alias expansion.
 */
function buildTagMatchClause(tag) {
  const expansion = getTagAliasGroup(tag);
  const tags = expansion.tags.length > 0 ? expansion.tags : [tag];
  const params = [];
  let clause = '';

  if (tags.length === 1) {
    clause = 'tag_name = ?';
    params.push(tags[0]);
  } else {
    clause = `tag_name IN (${tags.map(() => '?').join(', ')})`;
    params.push(...tags);
  }

  if (expansion.includesClockTimes) {
    clause = `(${clause} OR ${SQLITE_TIME_TAG_CLAUSE})`;
  }

  return { clause, params };
}

/**
 * Compiles a single condition on a tag instance into SQL clauses and params.
 */
function compileConditionSql(cond, tag, isWildcardTag, effectiveUserId, needTagInstanceId = false) {
  const params = [effectiveUserId];
  let sql = needTagInstanceId
    ? 'SELECT note_id, tag_instance_id FROM note_attributes WHERE user_id = ?'
    : 'SELECT note_id FROM note_attributes WHERE user_id = ?';

  if (!isWildcardTag) {
    const tagClause = buildTagMatchClause(tag);
    sql += ` AND ${tagClause.clause}`;
    params.push(...tagClause.params);
  }

  if (cond.type === 'presence') {
    if (RELATION_KEYS.has(cond.key)) {
      sql += ' AND is_relation = 1';
    } else {
      sql += ' AND attr_key = ? AND attr_value IS NOT NULL';
      params.push(cond.key);
    }
  } else if (cond.type === 'num') {
    sql += ` AND attr_key = ? AND num_value ${cond.op} ?`;
    params.push(cond.key, cond.value);
  } else if (cond.type === 'kv') {
    if (cond.op === '!=') {
      sql += ' AND attr_key = ? AND LOWER(attr_value) != LOWER(?)';
      params.push(cond.key, String(cond.value));
    } else {
      sql += ' AND attr_key = ? AND LOWER(attr_value) = LOWER(?)';
      params.push(cond.key, String(cond.value));
    }
  } else if (cond.type === 'pos') {
    sql += ' AND ((attr_key = ? AND LOWER(attr_value) = LOWER(?)) OR (attr_key = ? AND LOWER(attr_value) = ?))';
    params.push('__val__', String(cond.value), String(cond.value).toLowerCase(), 'true');
  }

  return { sql, params };
}

/**
 * Compiles an individual positive or negated term into a SQL subquery returning note_id.
 */
function compileTermSubquery(term, effectiveUserId) {
  if (term.kind === 'text') {
    return {
      sql: 'SELECT id AS note_id FROM notes WHERE (user_id = ? OR (user_id IS NULL AND ? = ?)) AND LOWER(content) LIKE LOWER(?)',
      params: [effectiveUserId, effectiveUserId, '__guest__', `%${term.value}%`],
    };
  }

  const { tag, isWildcardTag, conditions } = term;

  // Case A: No bracket conditions (e.g. `@todo` or `@*`)
  if (!conditions || conditions.length === 0) {
    if (isWildcardTag) {
      return {
        sql: 'SELECT note_id FROM note_attributes WHERE user_id = ? AND attr_key = ?',
        params: [effectiveUserId, '__tag__'],
      };
    }
    const tagClause = buildTagMatchClause(tag);
    return {
      sql: `SELECT note_id FROM note_attributes WHERE user_id = ? AND ${tagClause.clause} AND attr_key = ?`,
      params: [effectiveUserId, ...tagClause.params, '__tag__'],
    };
  }

  // Case B: Single condition inside brackets (e.g. `@todo[status=wip]`, `@*[color=red]`)
  if (conditions.length === 1) {
    return compileConditionSql(conditions[0], tag, isWildcardTag, effectiveUserId, false);
  }

  // Case C: Multiple conditions inside the same bracket (e.g. `@todo[status=wip, priority<=2]`)
  // Must bind to the same tag_instance_id via INTERSECT
  const subqueries = [];
  const params = [];

  for (const cond of conditions) {
    const compiled = compileConditionSql(cond, tag, isWildcardTag, effectiveUserId, true);
    subqueries.push(compiled.sql);
    params.push(...compiled.params);
  }

  return {
    sql: `SELECT note_id FROM (\n      ${subqueries.join('\n      INTERSECT\n      ')}\n    )`,
    params,
  };
}

/**
 * Compiles a full selector query string into a parameterized SQL subquery.
 *
 * @param {string} selectorStr
 * @param {string|null} userId
 * @returns {{ sql: string | null, params: any[], isEmpty: boolean, ast: any[] }}
 */
export function compileSelectorQuery(selectorStr, userId = null) {
  const effectiveUserId = userId || '__guest__';
  const hasInput = typeof selectorStr === 'string' && selectorStr.trim().length > 0;
  const ast = parseSelectorToAst(selectorStr);

  if (!ast || ast.length === 0) {
    if (hasInput) {
      // Non-empty selector that contained 0 valid tags/predicates (e.g. '][' or '???')
      return {
        sql: 'SELECT NULL WHERE 1=0',
        params: [],
        isEmpty: false,
        noValidTerms: true,
        ast: [],
      };
    }
    return {
      sql: null,
      params: [],
      isEmpty: true,
      ast: [],
    };
  }

  const orBranchesSql = [];
  const allParams = [];

  for (const branch of ast) {
    const positiveTerms = branch.filter((t) => !t.isNegated);
    const negatedTerms = branch.filter((t) => t.isNegated);

    let branchSql = '';
    const branchParams = [];

    // 1. Build positive intersection
    if (positiveTerms.length > 0) {
      const posSubqueries = [];
      for (const pt of positiveTerms) {
        const compiled = compileTermSubquery(pt, effectiveUserId);
        posSubqueries.push(compiled.sql);
        branchParams.push(...compiled.params);
      }
      branchSql = posSubqueries.length === 1
        ? posSubqueries[0]
        : posSubqueries.join('\n        INTERSECT\n        ');
    } else {
      // Standalone negation: Universe is all notes belonging to this user
      branchSql = 'SELECT id AS note_id FROM notes WHERE (user_id = ? OR (user_id IS NULL AND ? = ?))';
      branchParams.push(effectiveUserId, effectiveUserId, '__guest__');
    }

    // 2. Apply negative subtraction using EXCEPT
    if (negatedTerms.length > 0) {
      const negSubqueries = [];
      for (const nt of negatedTerms) {
        const compiled = compileTermSubquery(nt, effectiveUserId);
        negSubqueries.push(compiled.sql);
        branchParams.push(...compiled.params);
      }

      const combinedNeg = negSubqueries.length === 1
        ? negSubqueries[0]
        : `SELECT note_id FROM (\n          ${negSubqueries.join('\n          UNION\n          ')}\n        )`;

      branchSql = `${branchSql}\n        EXCEPT\n        ${combinedNeg}`;
    }

    orBranchesSql.push(branchSql);
    allParams.push(...branchParams);
  }

  // Combine OR branches with UNION
  let finalSql = '';
  if (orBranchesSql.length === 1) {
    finalSql = orBranchesSql[0];
  } else {
    finalSql = orBranchesSql
      .map((bs) => `SELECT note_id FROM (\n      ${bs}\n    )`)
      .join('\n    UNION\n    ');
  }

  return {
    sql: finalSql,
    params: allParams,
    isEmpty: false,
    ast,
  };
}

/**
 * Executes a selector search query against SQLite, supporting scope, date, and text filters.
 */
export function executeSelectorSearch(db, selectorStr, userId = null, options = {}) {
  const effectiveUserId = userId || '__guest__';
  const compiled = compileSelectorQuery(selectorStr, effectiveUserId);

  const scope = options.scope || 'all';
  const date = options.date;
  const startDate = options.startDate;
  const endDate = options.endDate;
  const text = options.text;
  const parsedLimit = parseInt(options.limit, 10);
  const limit = Math.max(1, Math.min(500, Number.isFinite(parsedLimit) ? parsedLimit : 50));
  const parsedOffset = parseInt(options.offset, 10);
  const offset = Math.max(0, Number.isFinite(parsedOffset) ? parsedOffset : 0);

  let query = 'SELECT * FROM notes WHERE 1=1';
  const queryParams = [];

  // Tenant scoping on outer notes query
  if (userId) {
    query += ' AND user_id = ?';
    queryParams.push(userId);
  } else {
    query += " AND (user_id IS NULL OR user_id = '__guest__')";
  }

  // Apply selector subquery constraint
  if (!compiled.isEmpty && compiled.sql) {
    query += ` AND id IN (\n    ${compiled.sql}\n  )`;
    queryParams.push(...compiled.params);
  }

  // Scope filter
  if (scope && scope !== 'all') {
    query += ' AND scope = ?';
    queryParams.push(scope);
  }

  // Fulltext / content match
  if (text && typeof text === 'string' && text.trim()) {
    query += ' AND content LIKE ?';
    queryParams.push(`%${text.trim()}%`);
  }

  // Ordering: most recent notes first (by calendar start date or creation timestamp)
  query += ' ORDER BY COALESCE(start_at, created_at) DESC, created_at DESC';

  const rows = db.prepare(query).all(...queryParams);
  let results = rows.map(formatUnifiedNote);

  // In-memory date / range filtering (for targets arrays)
  if (date || startDate || endDate) {
    results = results.filter((note) => {
      if (date) {
        if (note.scope === 'day' && !note.targets.includes(date)) return false;
        if (note.scope !== 'day' && scope !== 'all') return false;
      } else if (startDate || endDate) {
        if (note.scope === 'day') {
          const inRange = note.targets.some((d) => {
            if (startDate && d < startDate) return false;
            if (endDate && d > endDate) return false;
            return true;
          });
          if (!inRange) return false;
        } else if (scope !== 'all') {
          return false;
        }
      }
      return true;
    });
  }

  const total = results.length;
  const paged = results.slice(offset, offset + limit);

  return {
    total,
    limit,
    offset,
    notes: paged,
    compiledSql: compiled.sql,
  };
}
