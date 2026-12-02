import React, { useState, useRef, useMemo } from 'react';
import {
  Filter,
  X,
  Plus,
  Sparkles,
  EyeOff,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import { useTagDefinitions } from '../../context/TagDefinitionsContext';
import { getTagPrototype } from '../../utils/tagPrototypes';
import {
  decomposeFilterExpression,
  serializeConjunctionTerms,
  type SelectorTerm,
} from '../../utils/selectorParser';
import {
  collectObservedTags,
  getSelectorAutocompleteSuggestions,
  applySelectorSuggestion,
  type SelectorSuggestion,
} from '../../utils/tagSuggestions';

interface FilterBarProps {
  isOpen: boolean;
  activeFilter: string | null;
  onChangeFilter: (selector: string | null) => void;
  onCloseBar: () => void;
  allNotes: Array<{ content: string; isStruck?: boolean }>;
  matchCount: number;
  showStruckItems: boolean;
  onShowStruckItems: () => void;
  hiddenNewNotesCount: number;
  onDismissHiddenNotice: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  isOpen,
  activeFilter,
  onChangeFilter,
  onCloseBar,
  allNotes,
  matchCount,
  showStruckItems,
  onShowStruckItems,
  hiddenNewNotesCount,
  onDismissHiddenNotice,
}) => {
  const { definitions } = useTagDefinitions();
  const [inputVal, setInputVal] = useState('');
  const [isEditingCompound, setIsEditingCompound] = useState(false);
  const [selectedSuggestionIdx, setSelectedSuggestionIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const decomposed = useMemo(
    () => decomposeFilterExpression(activeFilter || ''),
    [activeFilter]
  );

  const observed = useMemo(() => collectObservedTags(allNotes), [allNotes]);

  const suggestions = useMemo(
    () => getSelectorAutocompleteSuggestions(inputVal, definitions, observed),
    [inputVal, definitions, observed]
  );

  const effectiveIsEditingCompound = isEditingCompound && decomposed.isCompoundOr;
  const activeSuggestionIdx =
    suggestions.length > 0 ? Math.min(selectedSuggestionIdx, suggestions.length - 1) : 0;

  if (!isOpen && !activeFilter) {
    return null;
  }

  const commitInput = () => {
    const trimmed = inputVal.trim();
    if (!trimmed) return;

    if (effectiveIsEditingCompound) {
      onChangeFilter(trimmed);
      setInputVal('');
      setIsEditingCompound(false);
      return;
    }

    // If the user typed an OR / ; query, replace as compound expression;
    // otherwise append new term(s) to existing conjunction
    const nextDecomp = decomposeFilterExpression(trimmed);
    if (nextDecomp.isCompoundOr || !activeFilter || decomposed.isCompoundOr) {
      onChangeFilter(trimmed);
    } else {
      const combined = `${activeFilter.trim()} ${trimmed}`.trim();
      onChangeFilter(combined);
    }
    setInputVal('');
    setSelectedSuggestionIdx(0);
  };

  const handleToggleTermNegation = (idx: number) => {
    const nextTerms: SelectorTerm[] = decomposed.terms.map((t, i) => {
      if (i !== idx || t.kind !== 'tag') return t;
      return { ...t, isNegated: !t.isNegated };
    });
    const serialized = serializeConjunctionTerms(nextTerms);
    onChangeFilter(serialized || null);
  };

  const handleRemoveTerm = (idx: number) => {
    const nextTerms = decomposed.terms.filter((_, i) => i !== idx);
    const serialized = serializeConjunctionTerms(nextTerms);
    onChangeFilter(serialized || null);
  };

  const handleApplySuggestion = (suggestion: SelectorSuggestion) => {
    const updated = applySelectorSuggestion(inputVal, suggestion);
    setInputVal(updated);
    inputRef.current?.focus();
  };

  const handleStartEditCompound = () => {
    setIsEditingCompound(true);
    setInputVal(activeFilter || '');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  return (
    <div
      data-filter-bar="true"
      className="flex-none shrink-0 w-full z-20 border-b border-canvas-border bg-canvas-subtle/90 text-ink px-3 sm:px-4 py-1.5 font-mono text-xs transition-colors"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {/* Label */}
        <div className="flex items-center gap-1 text-ink-secondary shrink-0 mr-0.5">
          <Filter className="w-3.5 h-3.5 text-accent" />
          <span className="hidden sm:inline font-semibold text-[11px] uppercase tracking-wider">
            Filter
          </span>
        </div>

        {/* Active Conjunction Chips */}
        {!decomposed.isCompoundOr &&
          decomposed.terms.map((term, idx) => {
            if (term.kind === 'text') {
              return (
                <span
                  key={`text-${idx}-${term.value}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-badge border border-canvas-border bg-canvas text-ink text-xs"
                  title="Text filter term"
                >
                  <span className="max-w-[140px] truncate">"{term.value}"</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTerm(idx)}
                    className="p-0.5 rounded-badge text-ink-secondary hover:text-ink hover:bg-canvas-subtle cursor-pointer"
                    title="Remove filter term"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            }

            const proto = getTagPrototype(term.tag, definitions);
            const condLabel =
              term.conditions.length > 0
                ? `[${term.conditions
                    .map((c) =>
                      c.type === 'pos'
                        ? String(c.value)
                        : c.type === 'presence'
                        ? `${c.key}=*`
                        : `${c.key}${c.op || '='}${c.value}`
                    )
                    .join(', ')}]`
                : '';

            return (
              <span
                key={`tag-${idx}-${term.tag}-${term.isNegated}`}
                className={`inline-flex items-center gap-1 pl-1.5 pr-1 py-0.5 rounded-badge border text-xs transition-colors ${
                  term.isNegated
                    ? 'bg-canvas border-accent/50 text-accent'
                    : 'bg-canvas border-canvas-border-strong text-ink'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleToggleTermNegation(idx)}
                  className="inline-flex items-center gap-1.5 cursor-pointer hover:opacity-80"
                  title={
                    term.isNegated
                      ? `Excluded (${term.raw}) — click to include`
                      : `Included (${term.raw}) — click to exclude (!@...)`
                  }
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: proto.color }}
                  />
                  <span className={term.isNegated ? 'font-bold' : 'font-medium'}>
                    {term.isNegated ? `!@${term.tag}` : `@${term.tag}`}
                    {condLabel}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveTerm(idx)}
                  className="p-0.5 rounded-badge text-ink-secondary hover:text-ink hover:bg-canvas-subtle cursor-pointer"
                  title="Remove filter term"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}

        {/* Compound OR Expression Chip */}
        {decomposed.isCompoundOr && activeFilter && !effectiveIsEditingCompound && (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-badge border border-accent/40 bg-canvas text-ink text-xs">
            <button
              type="button"
              onClick={handleStartEditCompound}
              className="inline-flex items-center gap-1 hover:text-accent cursor-pointer max-w-[260px] truncate"
              title="Click to edit compound OR expression"
            >
              <Pencil className="w-3 h-3 text-accent shrink-0" />
              <span className="truncate">{activeFilter}</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeFilter(null)}
              className="p-0.5 rounded-badge text-ink-secondary hover:text-ink hover:bg-canvas-subtle cursor-pointer"
              title="Clear filter"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        )}

        {/* Inline Add / Edit Term Input */}
        <div className="relative flex-1 min-w-[180px] max-w-md flex items-center">
          <div className="flex items-center gap-1 w-full px-2 py-0.5 rounded-btn border border-canvas-border bg-canvas focus-within:border-accent">
            <Plus className="w-3 h-3 text-ink-secondary shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                setSelectedSuggestionIdx(0);
              }}
              onKeyDown={(e) => {
                if (suggestions.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedSuggestionIdx((prev) => (prev + 1) % suggestions.length);
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedSuggestionIdx(
                      (prev) => (prev - 1 + suggestions.length) % suggestions.length
                    );
                    return;
                  }
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    handleApplySuggestion(suggestions[activeSuggestionIdx]);
                    return;
                  }
                }

                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (suggestions.length > 0 && inputVal.endsWith('!')) {
                    handleApplySuggestion(suggestions[activeSuggestionIdx]);
                    return;
                  }
                  commitInput();
                } else if (
                  e.key === 'Backspace' &&
                  inputVal === '' &&
                  !decomposed.isCompoundOr &&
                  decomposed.terms.length > 0
                ) {
                  handleRemoveTerm(decomposed.terms.length - 1);
                } else if (e.key === 'Escape') {
                  if (effectiveIsEditingCompound) {
                    setIsEditingCompound(false);
                    setInputVal('');
                  } else if (inputVal) {
                    setInputVal('');
                  } else if (!activeFilter) {
                    onCloseBar();
                  } else {
                    inputRef.current?.blur();
                  }
                }
              }}
              placeholder={
                effectiveIsEditingCompound
                  ? 'Edit filter expression...'
                  : 'Add @link, !@link, @project[web]...'
              }
              className="flex-1 min-w-0 bg-transparent border-0 text-xs font-mono text-ink placeholder:text-ink-strike focus:outline-none"
              aria-label="Filter notes by tag selector"
            />
            {inputVal.trim() && (
              <button
                type="button"
                onClick={commitInput}
                className="px-1.5 py-0.5 text-[10px] font-bold rounded-badge bg-accent text-accent-fg hover:bg-accent-hover cursor-pointer shrink-0"
              >
                Add
              </button>
            )}
          </div>

          {/* Autocomplete Suggestions Popover */}
          {suggestions.length > 0 && (
            <div className="absolute left-0 top-full mt-1 z-40 w-full min-w-[260px] max-w-sm bg-canvas border border-canvas-border-strong rounded-box shadow-xl py-1 max-h-56 overflow-y-auto">
              <div className="px-2.5 py-1 text-[10px] text-ink-secondary border-b border-canvas-border flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-accent" />
                  <span>Suggestions</span>
                </span>
                <span>Tab to insert • ↵ to filter</span>
              </div>
              {suggestions.map((s, idx) => (
                <button
                  key={`${s.label}-${idx}`}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleApplySuggestion(s);
                  }}
                  onMouseEnter={() => setSelectedSuggestionIdx(idx)}
                  className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    idx === activeSuggestionIdx
                      ? 'bg-canvas-subtle-hover text-ink'
                      : 'text-ink hover:bg-canvas-subtle'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="font-semibold truncate">{s.label}</span>
                  </span>
                  <span className="text-[10px] text-ink-secondary truncate max-w-[150px]">
                    {s.description}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Match Count, Struck Indicator, Clear / Close */}
        <div className="flex items-center gap-1.5 ml-auto shrink-0">
          {activeFilter && (
            <span className="text-[11px] text-ink-secondary px-1.5 py-0.5 rounded-badge bg-canvas border border-canvas-border">
              {matchCount} {matchCount === 1 ? 'match' : 'matches'}
            </span>
          )}

          {!showStruckItems && (
            <button
              type="button"
              onClick={onShowStruckItems}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-badge border border-canvas-border bg-canvas text-ink-secondary hover:text-ink hover:border-accent transition-colors cursor-pointer text-[11px]"
              title="Completed/struck items are hidden by the Eye toggle. Click to show them."
            >
              <EyeOff className="w-3 h-3 text-ink-strike" />
              <span className="hidden sm:inline">Struck hidden</span>
            </button>
          )}

          {activeFilter && (
            <button
              type="button"
              onClick={() => {
                setInputVal('');
                onChangeFilter(null);
              }}
              className="px-2 py-0.5 rounded-btn border border-canvas-border bg-canvas hover:bg-canvas-subtle-hover text-ink-secondary hover:text-ink text-[11px] font-medium cursor-pointer transition-colors"
              title="Clear active filter"
            >
              Clear
            </button>
          )}

          {!activeFilter && (
            <button
              type="button"
              onClick={onCloseBar}
              className="p-1 rounded-btn text-ink-secondary hover:text-ink hover:bg-canvas-subtle-hover cursor-pointer"
              title="Hide filter bar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Dismissible Notice when newly created note does not match active filter */}
      {hiddenNewNotesCount > 0 && activeFilter && (
        <div className="mt-1.5 px-2.5 py-1 rounded-btn border border-accent/30 bg-today text-ink flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-accent shrink-0" />
            <span>
              {hiddenNewNotesCount} new {hiddenNewNotesCount === 1 ? 'note is' : 'notes are'} hidden by the active filter.
            </span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeFilter(null)}
              className="font-bold text-accent hover:underline cursor-pointer"
            >
              Clear filter
            </button>
            <button
              type="button"
              onClick={onDismissHiddenNotice}
              className="p-0.5 text-ink-secondary hover:text-ink cursor-pointer"
              title="Dismiss notice"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
