import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Tag as TagIcon,
  Sparkles,
  Filter,
  Calendar as CalendarIcon,
  ArrowRight,
  CornerDownLeft,
  RefreshCw,
} from 'lucide-react';
import type { NoteItem, WeekNote, MonthNote, UnifiedNote } from '../../types/calendar';
import { matchesSelector } from '../../utils/selectorMatcher';
import { useTagDefinitions } from '../../context/TagDefinitionsContext';
import {
  collectObservedTags,
  getSelectorAutocompleteSuggestions,
  applySelectorSuggestion,
  type SelectorSuggestion,
} from '../../utils/tagSuggestions';
import {
  parseSelectorExpression,
  formatSelectorTerm,
} from '../../utils/selectorParser';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  notes: NoteItem[];
  weekNotes?: WeekNote[];
  monthNotes?: MonthNote[];
  activeFilter: string | null;
  onApplyFilter: (selector: string | null) => void;
  onJumpToDate?: (dateKey: string) => void;
  onJumpToWeek?: (weekKey: string) => void;
  onJumpToMonth?: (monthKey: string) => void;
  onOpenFolio?: (noteId: string) => void;
}

/**
 * Sorts notes descending so the most recent (by target date/week/month or timestamp)
 * appear first at the top of the search results.
 */
function sortNotesByRecency(notesList: UnifiedNote[]): UnifiedNote[] {
  return [...notesList].sort((a, b) => {
    const targetA =
      (a.parentDates && a.parentDates[0]) ||
      (a.parentWeeks && a.parentWeeks[0]) ||
      (a.parentMonths && a.parentMonths[0]) ||
      (a.targets && a.targets[0]) ||
      '';
    const targetB =
      (b.parentDates && b.parentDates[0]) ||
      (b.parentWeeks && b.parentWeeks[0]) ||
      (b.parentMonths && b.parentMonths[0]) ||
      (b.targets && b.targets[0]) ||
      '';

    const timeA = targetA || a.startAt || a.updatedAt || a.createdAt || '';
    const timeB = targetB || b.startAt || b.updatedAt || b.createdAt || '';

    if (timeA !== timeB) {
      return timeB.localeCompare(timeA);
    }

    const createdA = a.updatedAt || a.createdAt || '';
    const createdB = b.updatedAt || b.createdAt || '';
    return createdB.localeCompare(createdA);
  });
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  notes,
  weekNotes = [],
  monthNotes = [],
  activeFilter,
  onApplyFilter,
  onJumpToDate,
  onJumpToWeek,
  onJumpToMonth,
  onOpenFolio,
}) => {
  const { definitions } = useTagDefinitions();
  const [query, setQuery] = useState(activeFilter || '');
  const [serverResults, setServerResults] = useState<UnifiedNote[] | null>(null);
  const [isSearchingServer, setIsSearchingServer] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allLocalNotes = useMemo<UnifiedNote[]>(
    () => [...notes, ...weekNotes, ...monthNotes],
    [notes, weekNotes, monthNotes]
  );

  const observed = useMemo(() => collectObservedTags(allLocalNotes), [allLocalNotes]);

  // Sync with activeFilter when opened
  useEffect(() => {
    if (isOpen) {
      setQuery(activeFilter || '');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen, activeFilter]);

  const autocompleteSuggestions = useMemo(
    () => getSelectorAutocompleteSuggestions(query, definitions, observed),
    [query, definitions, observed]
  );

  // Server-backed full SQLite search with 150ms debounce
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setServerResults(null);
      return;
    }

    const branches = parseSelectorExpression(trimmed, {
      maxLength: 0,
      maxTerms: 0,
      bareWordsAsTags: false,
    });

    const params = new URLSearchParams();
    if (branches.length <= 1) {
      const terms = branches[0] || [];
      const tagStrs = terms.filter((t) => t.kind === 'tag').map(formatSelectorTerm);
      const textStrs = terms.filter((t) => t.kind === 'text').map((t) => t.value);
      if (tagStrs.length > 0) params.set('selector', tagStrs.join(' AND '));
      if (textStrs.length > 0) params.set('text', textStrs.join(' '));
    } else {
      // Preserve OR disjunction across tag and quoted-text terms
      const serialized = branches
        .map((branch) => branch.map(formatSelectorTerm).join(' AND '))
        .join(' OR ');
      if (serialized) params.set('selector', serialized);
    }

    const timer = setTimeout(async () => {
      setIsSearchingServer(true);
      try {
        const res = await fetch(`/api/notes/search?${params.toString()}`, {
          credentials: 'same-origin',
        });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.notes)) {
            setServerResults(data.notes);
          }
        }
      } catch {
        // Fall back gracefully to local in-memory matches
      } finally {
        setIsSearchingServer(false);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [query]);

  // Hybrid matching across day, week, and month notes
  const matchedNotes = useMemo(() => {
    if (!query.trim()) return [];
    const local = allLocalNotes.filter((n) =>
      matchesSelector(n.content, n.isStruck, query, definitions)
    );
    if (!serverResults) return sortNotesByRecency(local);

    const map = new Map<string, UnifiedNote>();
    for (const n of local) map.set(n.id, n);
    for (const n of serverResults) {
      if (!map.has(n.id)) {
        map.set(n.id, n);
      }
    }
    return sortNotesByRecency(Array.from(map.values()));
  }, [allLocalNotes, query, serverResults, definitions]);

  if (!isOpen) return null;

  const handleApplyFilter = () => {
    const trimmed = query.trim();
    onApplyFilter(trimmed ? trimmed : null);
    onClose();
  };

  const handleClearFilter = () => {
    setQuery('');
    onApplyFilter(null);
    onClose();
  };

  const handleSelectSuggestion = (suggestion: SelectorSuggestion) => {
    setQuery((prev) => applySelectorSuggestion(prev, suggestion));
    inputRef.current?.focus();
  };

  const handleResultClick = (note: UnifiedNote) => {
    const scope = note.scope || (note.parentWeeks ? 'week' : note.parentMonths ? 'month' : 'day');
    const primaryTarget =
      (note.parentDates && note.parentDates[0]) ||
      (note.parentWeeks && note.parentWeeks[0]) ||
      (note.parentMonths && note.parentMonths[0]) ||
      (note.targets && note.targets[0]) ||
      '';

    if (scope === 'week' && primaryTarget && onJumpToWeek) {
      onJumpToWeek(primaryTarget);
      onClose();
      return;
    }
    if (scope === 'month' && primaryTarget && onJumpToMonth) {
      onJumpToMonth(primaryTarget);
      onClose();
      return;
    }
    if ((scope === 'day' || scope === 'time') && primaryTarget && onJumpToDate) {
      onJumpToDate(primaryTarget);
      onClose();
      return;
    }
    if (onOpenFolio) {
      onOpenFolio(note.id);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4 bg-black/40 backdrop-blur-xs animate-in fade-in duration-150 font-ui"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-canvas border-2 border-canvas-border-strong shadow-2xl rounded-box flex flex-col max-h-[80vh] animate-in zoom-in-95 duration-150 text-ink"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Bar */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-canvas-border bg-canvas-subtle">
          {isSearchingServer ? (
            <RefreshCw className="w-4 h-4 text-accent animate-spin shrink-0" />
          ) : (
            <span className="font-mono font-bold text-accent text-sm select-none">&gt;</span>
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleApplyFilter();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Search or filter (@link, !@link, @link @project[web])..."
            className="flex-1 bg-transparent border-0 text-xs sm:text-sm font-mono text-ink placeholder:text-ink-strike focus:outline-none"
          />

          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-btn text-ink-secondary hover:text-ink hover:bg-canvas-subtle-hover cursor-pointer"
              title="Clear input"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleApplyFilter}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-medium rounded-btn bg-accent text-accent-fg hover:bg-accent-hover transition-colors cursor-pointer shrink-0"
            title="Filter timeline view by this query (Enter)"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filter</span>
            <CornerDownLeft className="w-3 h-3 text-accent-fg/70" />
          </button>
        </div>

        {/* Autocomplete Dropdown Pills */}
        {autocompleteSuggestions.length > 0 && (
          <div className="px-4 py-2 border-b border-canvas-border bg-canvas-subtle/50 flex items-center gap-1.5 flex-wrap text-xs font-mono">
            <span className="text-[11px] font-mono text-ink-secondary flex items-center gap-1 mr-1">
              <Sparkles className="w-3 h-3 text-accent" /> suggestions:
            </span>
            {autocompleteSuggestions.map((s, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelectSuggestion(s)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-badge text-xs font-mono font-medium bg-canvas hover:bg-canvas-subtle text-ink border border-canvas-border hover:border-accent transition-all cursor-pointer"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Filter State Banner */}
        {activeFilter && (
          <div className="px-4 py-2 bg-today border-b border-accent/40 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-1.5 text-ink min-w-0">
              <span className="text-ink-secondary shrink-0">Active Filter:</span>
              <span className="px-1.5 py-0.2 bg-canvas border border-accent/40 font-bold text-accent rounded-badge truncate">
                {activeFilter}
              </span>
            </div>
            <button
              type="button"
              onClick={handleClearFilter}
              className="text-xs font-mono font-medium text-ink-secondary hover:text-accent cursor-pointer shrink-0 ml-2"
            >
              Clear Filter
            </button>
          </div>
        )}

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5 min-h-[160px] max-h-[400px] font-mono">
          {query.trim() === '' ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-8 h-8 rounded-box bg-canvas-subtle border border-canvas-border flex items-center justify-center text-accent mx-auto">
                <TagIcon className="w-4 h-4" />
              </div>
              <p className="text-xs font-mono font-bold text-ink">
                Search or filter with structured tag selectors
              </p>
              <div className="flex justify-center gap-2 text-[11px] font-mono text-ink-secondary flex-wrap max-w-md mx-auto">
                <button
                  type="button"
                  onClick={() => setQuery('@link')}
                  className="px-2 py-0.5 bg-canvas-subtle border border-canvas-border hover:border-accent rounded-badge cursor-pointer"
                >
                  @link
                </button>
                <button
                  type="button"
                  onClick={() => setQuery('!@link')}
                  className="px-2 py-0.5 bg-canvas-subtle border border-canvas-border hover:border-accent rounded-badge cursor-pointer"
                >
                  !@link
                </button>
                <button
                  type="button"
                  onClick={() => setQuery('@link @project[web]')}
                  className="px-2 py-0.5 bg-canvas-subtle border border-canvas-border hover:border-accent rounded-badge cursor-pointer"
                >
                  @link @project[web]
                </button>
                <button
                  type="button"
                  onClick={() => setQuery('@todo[status=wip]')}
                  className="px-2 py-0.5 bg-canvas-subtle border border-canvas-border hover:border-accent rounded-badge cursor-pointer"
                >
                  @todo[status=wip]
                </button>
              </div>
            </div>
          ) : matchedNotes.length === 0 ? (
            <div className="py-10 text-center text-xs font-mono text-ink-strike">
              No entries match "{query}"
            </div>
          ) : (
            <>
              <div className="text-[11px] font-mono text-ink-secondary px-2 py-1">
                Matched {matchedNotes.length} entry(s):
              </div>
              {matchedNotes.map((note) => {
                const scope =
                  note.scope || (note.parentWeeks ? 'week' : note.parentMonths ? 'month' : 'day');
                const targetLabel =
                  note.parentDates?.[0] ||
                  note.parentWeeks?.[0] ||
                  note.parentMonths?.[0] ||
                  note.targets?.[0] ||
                  '';

                return (
                  <div
                    key={note.id}
                    onClick={() => handleResultClick(note)}
                    className="p-2.5 rounded-btn border border-canvas-border bg-canvas hover:bg-canvas-subtle hover:border-canvas-border-strong transition-all cursor-pointer flex items-center justify-between gap-3 group"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-mono text-ink truncate">
                        {note.isStruck ? (
                          <span className="line-through text-ink-strike">{note.content}</span>
                        ) : (
                          note.content
                        )}
                      </div>
                      {(targetLabel || scope !== 'day') && (
                        <div className="flex items-center gap-1.5 text-[10px] font-mono text-ink-secondary mt-0.5">
                          <CalendarIcon className="w-3 h-3 text-accent shrink-0" />
                          {scope !== 'day' && (
                            <span className="uppercase px-1 py-0.2 rounded-badge bg-canvas-subtle border border-canvas-border text-[9px] font-bold">
                              {scope}
                            </span>
                          )}
                          <span>{targetLabel}</span>
                        </div>
                      )}
                    </div>
                    <ArrowRight className="w-4 h-4 text-canvas-border-strong group-hover:text-accent transition-colors shrink-0" />
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="px-4 py-2 border-t border-canvas-border bg-canvas-subtle flex items-center justify-between text-[11px] font-mono text-ink-secondary">
          <span>Enter to filter • Esc to close</span>
          {activeFilter && <span className="text-accent font-bold">Filter Active</span>}
        </div>
      </div>
    </div>
  );
};
