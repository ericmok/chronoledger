import React, { useState, useMemo } from 'react';
import { Plus, Link2 } from 'lucide-react';
import type { WeekNote, NoteScope } from '../../types/calendar';
import type { WeekBlock } from '../../utils/dateUtils';
import { analyzeWeekSpan } from '../../utils/dateUtils';
import { matchesSelector } from '../../utils/selectorMatcher';
import { useTagDefinitions } from '../../context/TagDefinitionsContext';
import { NoteCard } from '../common/NoteCard';
import { WeekNoteInlineForm, type WeekOption } from './WeekNoteInlineForm';

export interface WeekFocusPanelProps {
  weekBlock: WeekBlock;
  currentWeekNotes: WeekNote[];
  isAddingWeekNote: boolean;
  availableWeeks?: WeekOption[];
  onStartAddWeekNote: (weekKey: string) => void;
  onCancelAddWeekNote: () => void;
  onAddWeekNote: (content: string, parentWeeks: string[], colorTag?: string) => void;
  onToggleStrikeWeekNote: (id: string) => void;
  onRemoveWeekNote: (id: string) => void;
  onUpdateWeekNote?: (id: string, newContent: string, parentWeeks?: string[], colorTag?: string) => void;
  onAcceptNoteRevision?: (noteId: string) => void;
  onReorderWeekNotes?: (sourceNoteId: string, targetNoteId: string, position: 'before' | 'after', targetWeek?: string) => void;
  onMoveWeekNoteToWeek?: (noteId: string, targetWeek: string, position?: 'start' | 'end') => void;
  onMoveNoteScope?: (noteId: string, targetScope: NoteScope, targetTargets: string[], position?: 'start' | 'end') => boolean;
  onJumpToWeek?: (weekKey: string) => void;
  onSizeChange?: () => void;
  onOpenFolio?: (noteId: string) => void;
  activeFilter?: string | null;
  isFullWidth?: boolean;
  className?: string;
}

export const WeekFocusPanel: React.FC<WeekFocusPanelProps> = ({
  weekBlock,
  currentWeekNotes,
  isAddingWeekNote,
  availableWeeks = [],
  onStartAddWeekNote,
  onCancelAddWeekNote,
  onAddWeekNote,
  onToggleStrikeWeekNote,
  onRemoveWeekNote,
  onUpdateWeekNote,
  onAcceptNoteRevision,
  onReorderWeekNotes,
  onMoveWeekNoteToWeek,
  onMoveNoteScope,
  onJumpToWeek,
  onSizeChange,
  onOpenFolio,
  activeFilter,
  isFullWidth = false,
  className,
}) => {
  const { definitions } = useTagDefinitions();
  const visibleWeekNotes = useMemo(() => {
    if (!activeFilter) return currentWeekNotes;
    return currentWeekNotes.filter((wn) =>
      matchesSelector(wn.content, wn.isStruck, activeFilter, definitions)
    );
  }, [currentWeekNotes, activeFilter, definitions]);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [dropPos, setDropPos] = useState<'before' | 'after' | null>(null);
  const [isWeekDragOver, setIsWeekDragOver] = useState(false);

  const handleWeekNoteDrop = (e: React.DragEvent<HTMLElement>, targetNoteId: string, position: 'before' | 'after') => {
    try {
      const raw = e.dataTransfer.getData('text/plain');
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.id) {
        // Cross-horizon move: if dragged from day or month, transition scope in-place
        if (data.scope && data.scope !== 'week') {
          onMoveNoteScope?.(data.id, 'week', [weekBlock.weekKey], position === 'before' ? 'start' : 'end');
        } else if (data.type === 'week-note') {
          onReorderWeekNotes?.(data.id, targetNoteId, position, weekBlock.weekKey);
        } else if (data.type === 'daily-note' || data.type === 'month-note') {
          onMoveNoteScope?.(data.id, 'week', [weekBlock.weekKey], position === 'before' ? 'start' : 'end');
        }
      }
    } catch (err) {
      console.error('Failed to parse drag drop data:', err);
    } finally {
      setDropTargetId(null);
      setDropPos(null);
      setActiveDragId(null);
      setIsWeekDragOver(false);
    }
  };

  return (
    <div
      data-week-panel="true"
      data-date-string={weekBlock.startDate.dateString}
      data-week-key={weekBlock.weekKey}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button, form, input, textarea, select')) return;
        onStartAddWeekNote(weekBlock.weekKey);
      }}
      title="Weekly notes — double-click to add note"
      className={
        className
          ? className
          : isFullWidth
          ? `w-full p-3.5 flex flex-col justify-between group/weekpanel transition-colors cursor-pointer rounded-box border border-canvas-border ${
              weekBlock.containsToday
                ? 'bg-today border-accent shadow-xs'
                : 'bg-canvas-subtle/50 hover:bg-canvas-subtle'
            }`
          : `sticky top-2 self-start w-full max-h-[calc(100vh-80px)] p-2.5 flex flex-col justify-between group/weekpanel transition-all cursor-pointer rounded-box border border-canvas-border shadow-xs ${
              weekBlock.containsToday
                ? 'bg-today border-accent shadow-xs hover:brightness-95'
                : 'bg-canvas-card hover:bg-canvas-subtle hover:border-canvas-border-strong'
            }`
      }
    >
      {/* Week Header & Notes Section (expands to utilize full vertical space of the week) */}
      <div className="flex-1 flex flex-col min-h-0">
        <div
          className="flex items-baseline justify-between border-b border-canvas-border pb-1 mb-1.5 shrink-0"
        >
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="font-mono text-xs font-bold text-ink shrink-0 flex items-center gap-1">
              <span>W{String(weekBlock.weekNumber).padStart(2, '0')}</span>
              {weekBlock.containsToday && (
                <span className="w-1.5 h-1.5 rounded-full bg-accent" />
              )}
            </span>
            <span className="text-[10px] font-mono text-ink-secondary truncate">
              {weekBlock.startDate.monthName} {weekBlock.startDate.dayOfMonth} – {weekBlock.endDate.monthName} {weekBlock.endDate.dayOfMonth}
            </span>
          </div>
        </div>

        {/* Week Notes List */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            setIsWeekDragOver(true);
          }}
          onDragLeave={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (
              e.clientY < rect.top ||
              e.clientY >= rect.bottom ||
              e.clientX < rect.left ||
              e.clientX >= rect.right
            ) {
              setIsWeekDragOver(false);
            }
          }}
          onDrop={(e) => {
            try {
              const raw = e.dataTransfer.getData('text/plain');
              if (!raw) return;
              const data = JSON.parse(raw);
              if (data.id) {
                if (data.scope && data.scope !== 'week') {
                  onMoveNoteScope?.(data.id, 'week', [weekBlock.weekKey], 'end');
                } else if (data.type === 'week-note') {
                  if (!dropTargetId) {
                    onMoveWeekNoteToWeek?.(data.id, weekBlock.weekKey, 'end');
                  }
                } else if (data.type === 'daily-note' || data.type === 'month-note') {
                  onMoveNoteScope?.(data.id, 'week', [weekBlock.weekKey], 'end');
                }
              }
            } catch (err) {
              console.error('Failed to parse drag drop data:', err);
            } finally {
              setIsWeekDragOver(false);
              setDropTargetId(null);
              setDropPos(null);
              setActiveDragId(null);
            }
          }}
          className={`flex-1 overflow-y-auto pr-0.5 transition-colors ${
            isWeekDragOver && !dropTargetId ? 'bg-today/40 ring-1 ring-accent/30 p-1' : ''
          }`}
        >
          {visibleWeekNotes.length === 0 && !isAddingWeekNote && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onStartAddWeekNote(weekBlock.weekKey);
              }}
              className="w-full h-full min-h-[60px] my-auto py-2 px-2 border border-dashed border-canvas-border hover:border-accent rounded-box flex flex-col items-center justify-center text-center bg-canvas/60 hover:bg-canvas transition-all cursor-pointer group/placeholder"
              title="Click or double-click to add weekly note"
            >
              <div className="flex items-center gap-1.5 text-xs font-mono text-ink-secondary group-hover/placeholder:text-accent">
                <Plus className="w-3.5 h-3.5 text-accent" />
                <span>{activeFilter && currentWeekNotes.length > 0 ? 'No matches' : 'Add note'}</span>
              </div>
              <span className="text-[9px] font-mono text-ink-strike mt-0.5">
                {activeFilter && currentWeekNotes.length > 0 ? 'double-click to add' : 'or double-click'}
              </span>
            </button>
          )}

          {visibleWeekNotes.map((wn) => {
            if (editingNoteId === wn.id) {
              return (
                <WeekNoteInlineForm
                  key={wn.id}
                  initialContent={wn.content}
                  initialWeeks={wn.parentWeeks}
                  initialColorTag={wn.colorTag}
                  currentWeekKey={weekBlock.weekKey}
                  availableWeeks={availableWeeks}
                  onSubmit={(content, parentWeeks, colorTag) => {
                    onUpdateWeekNote?.(wn.id, content, parentWeeks, colorTag);
                    setEditingNoteId(null);
                  }}
                  onCancel={() => setEditingNoteId(null)}
                  submitLabel="Save"
                />
              );
            }

            const isMulti = wn.parentWeeks.length > 1;
            const spanInfo = isMulti ? analyzeWeekSpan(wn.parentWeeks, availableWeeks) : null;
            const multiBadge = isMulti && spanInfo ? (
              <div className="flex flex-wrap items-center gap-1 mt-0.5 text-[9px] font-mono text-[#7E7F85]">
                {spanInfo.isContiguous ? (
                  <span className="inline-flex items-center gap-1 bg-[#EBE5DA] px-1.5 py-0.5 rounded text-[9px] text-[#55565B]">
                    <Link2 className="w-2.5 h-2.5 text-[#83C5BE]" />
                    <span>{spanInfo.count}w span</span>
                    <span className="text-[#8E8F95]">
                      ({spanInfo.startWeek.slice(5)} → {spanInfo.endWeek.slice(5)})
                    </span>
                  </span>
                ) : (
                  <div className="inline-flex flex-wrap items-center gap-1 bg-[#EBE5DA] px-1.5 py-0.5 rounded text-[9px] text-[#55565B]">
                    <Link2 className="w-2.5 h-2.5 text-[#D23B38]" />
                    <span>Linked:</span>
                    {wn.parentWeeks.map((wk) => (
                      <button
                        key={wk}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onJumpToWeek?.(wk);
                        }}
                        className={`hover:underline cursor-pointer ${
                          wk === weekBlock.weekKey ? 'font-bold text-[#2B2C30]' : 'text-[#7E7F85]'
                        }`}
                        title={`Jump to ${wk}`}
                      >
                        {wk.slice(5)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null;

            return (
              <NoteCard
                key={wn.id}
                id={wn.id}
                content={wn.content}
                originalContent={wn.originalContent}
                isStruck={wn.isStruck}
                colorTag={wn.colorTag}
                badge={multiBadge}
                density="compact"
                variant="minimal"
                onToggleStrike={onToggleStrikeWeekNote}
                onRemove={onRemoveWeekNote}
                onStartEdit={() => setEditingNoteId(wn.id)}
                onUpdate={(id, text) => onUpdateWeekNote?.(id, text, wn.parentWeeks, wn.colorTag)}
                onAcceptEdit={onAcceptNoteRevision}
                onSizeChange={onSizeChange}
                onOpenFolio={onOpenFolio}
                onDragStart={(e, id) => {
                  e.dataTransfer.setData(
                    'text/plain',
                    JSON.stringify({ type: 'week-note', scope: 'week', noteType: 'chrono-note', id, sourceWeek: weekBlock.weekKey })
                  );
                  setActiveDragId(id);
                }}
                onDragOver={(_e, id, pos) => {
                  setDropTargetId(id);
                  setDropPos(pos);
                }}
                onDragLeave={(_e, id) => {
                  if (dropTargetId === id) {
                    setDropTargetId(null);
                    setDropPos(null);
                  }
                }}
                onDrop={(e, id, pos) => {
                  handleWeekNoteDrop(e, id, pos);
                }}
                onDragEnd={() => {
                  setActiveDragId(null);
                  setDropTargetId(null);
                  setDropPos(null);
                  setIsWeekDragOver(false);
                }}
                isBeingDragged={activeDragId === wn.id}
                dropIndicator={dropTargetId === wn.id ? dropPos : null}
              />
            );
          })}
        </div>
      </div>

      {/* Add Week Note Form / Button */}
      {(isAddingWeekNote || visibleWeekNotes.length > 0) && (
        <div className="pt-1 mt-0.5 shrink-0">
          {isAddingWeekNote ? (
            <WeekNoteInlineForm
              currentWeekKey={weekBlock.weekKey}
              availableWeeks={availableWeeks}
              onSubmit={(content, parentWeeks, colorTag) => {
                onAddWeekNote(content, parentWeeks, colorTag);
                onCancelAddWeekNote();
              }}
              onCancel={onCancelAddWeekNote}
              submitLabel="Add"
            />
          ) : (
            <button
              type="button"
              onClick={() => onStartAddWeekNote(weekBlock.weekKey)}
              className="text-[10px] font-mono text-[#71727A] hover:text-[#2B2C30] hover:bg-[#F2EDE4]/60 flex items-center justify-center gap-1 w-full py-1.5 rounded transition-all cursor-pointer"
              title="Add another weekly note"
            >
              <Plus className="w-3 h-3 text-[#D23B38]" />
              <span>Add weekly note</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
