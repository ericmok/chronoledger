import { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { useCalendarState } from './hooks/useCalendarState';
import { useResponsiveLayout, type HorizonPanel } from './hooks/useResponsiveLayout';
import {
  generateDateRangeSnapped,
  formatDateKey,
  parseDateKey,
  groupDatesIntoWeeks,
} from './utils/dateUtils';
import { Header } from './components/Header';
import { VerticalCalendar } from './components/VerticalCalendar';
import { AddNoteModal } from './components/AddNoteModal';
import { JigsawMonthGrid } from './components/JigsawMonthGrid';
import { AuthModal } from './components/auth/AuthModal';
import { AccountSettingsModal } from './components/auth/AccountSettingsModal';
import { checkAuthSession, logoutUser, type UserProfile } from './services/auth';
import { storage, STORAGE_KEYS } from './services/storage';
import { HorizonSlider } from './components/layout/HorizonSlider';
import { StandaloneWeekRoll } from './components/calendar/StandaloneWeekRoll';
import { StandaloneMonthReflectionsRoll } from './components/radar/StandaloneMonthReflectionsRoll';
import { NoteFolioModal } from './components/common/NoteFolioModal';
import { TagSettingsModal } from './components/settings/TagSettingsModal';
import { CommandPaletteModal } from './components/search/CommandPaletteModal';
import { FilterBar } from './components/search/FilterBar';
import { matchesSelector } from './utils/selectorMatcher';
import { useTagDefinitions } from './context/TagDefinitionsContext';

export function App() {
  const { definitions, refreshDefinitions } = useTagDefinitions();
  const {
    notes,
    weekNotes,
    monthNotes,
    drawings,
    circledDates,
    settings,
    addNote,
    toggleStrikeNote,
    removeNote,
    updateNote,
    acceptNoteRevision,
    reorderNotes,
    moveNoteToDate,
    addWeekNote,
    toggleStrikeWeekNote,
    removeWeekNote,
    updateWeekNote,
    reorderWeekNotes,
    moveWeekNoteToWeek,
    addMonthNote,
    toggleStrikeMonthNote,
    removeMonthNote,
    updateMonthNote,
    reorderMonthNotes,
    moveMonthNoteToMonth,
    moveNoteScope,
    addDrawing,
    removeDrawing,
    removeDrawings,
    toggleCircleDate,
    cycleCircleColor,
    updateSettings,
    exportBackup,
    importBackupFile,
    undo,
    redo,
    canUndo,
    canRedo,
    syncStatus,
    lastSyncedAt,
    forceSync,
    rehydrateRemoteCalendar,
    clearCalendarState,
  } = useCalendarState();

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAccountSettingsOpen, setIsAccountSettingsOpen] = useState(false);
  const [isTagSettingsOpen, setIsTagSettingsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeTagSelector, setActiveTagSelector] = useState<string | null>(() =>
    storage.loadActiveFilter()
  );
  const [isFilterBarOpen, setIsFilterBarOpen] = useState<boolean>(() =>
    Boolean(storage.loadActiveFilter())
  );
  const [hiddenNewNotesCount, setHiddenNewNotesCount] = useState(0);
  const [targetMonthKey, setTargetMonthKey] = useState<string | null>(null);
  const [unclaimedCount, setUnclaimedCount] = useState(0);
  const [isFirstSetup, setIsFirstSetup] = useState(false);

  // Synchronize active theme with document element for CSS variables & scrollbars
  useEffect(() => {
    const activeTheme = settings.themeMode || 'lupine';
    document.documentElement.setAttribute('data-theme', activeTheme);
  }, [settings.themeMode]);

  useEffect(() => {
    checkAuthSession().then((res) => {
      if (res.authenticated && res.user) {
        localStorage.setItem(STORAGE_KEYS.IS_AUTHENTICATED, 'true');
        setCurrentUser(res.user);
      } else {
        localStorage.removeItem(STORAGE_KEYS.IS_AUTHENTICATED);
        setUnclaimedCount(res.unclaimedCount);
        setIsFirstSetup(Boolean(res.isFirstSetup));
        if (res.isFirstSetup || res.unclaimedCount > 0) {
          setIsAuthModalOpen(true);
        }
      }
    });
  }, []);

  const handleLogout = async () => {
    await logoutUser();
    localStorage.removeItem(STORAGE_KEYS.IS_AUTHENTICATED);
    setCurrentUser(null);
    clearCalendarState();
    const session = await checkAuthSession();
    setUnclaimedCount(session.unclaimedCount);
    setIsFirstSetup(Boolean(session.isFirstSetup));
  };

  const [isAddNoteOpen, setIsAddNoteOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [scrollTargetDate, setScrollTargetDate] = useState<{ dateString: string; key: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Active long-form note folio state
  const [activeFolioNote, setActiveFolioNote] = useState<{
    id: string;
    content: string;
    title: string;
    subtitle?: string;
    type: 'daily' | 'week' | 'month';
  } | null>(null);

  const handleOpenFolio = useCallback(
    (noteId: string) => {
      const daily = notes.find((n) => n.id === noteId);
      if (daily) {
        setActiveFolioNote({
          id: daily.id,
          content: daily.content,
          title: `Note: ${daily.parentDates.join(', ')}`,
          subtitle: 'Daily Timeline Note',
          type: 'daily',
        });
        return;
      }

      const week = weekNotes.find((w) => w.id === noteId);
      if (week) {
        setActiveFolioNote({
          id: week.id,
          content: week.content,
          title: `Weekly Note: ${week.parentWeeks.join(', ')}`,
          subtitle: 'Weekly Scratch Pad',
          type: 'week',
        });
        return;
      }

      const month = monthNotes.find((m) => m.id === noteId);
      if (month) {
        setActiveFolioNote({
          id: month.id,
          content: month.content,
          title: `Month Horizon: ${month.parentMonths.join(', ')}`,
          subtitle: 'Monthly Reflection & Goals',
          type: 'month',
        });
        return;
      }
    },
    [notes, weekNotes, monthNotes]
  );

  const handleSaveFolio = useCallback(
    (newContent: string) => {
      if (!activeFolioNote) return;
      if (activeFolioNote.type === 'daily') {
        updateNote(activeFolioNote.id, newContent);
      } else if (activeFolioNote.type === 'week') {
        updateWeekNote(activeFolioNote.id, newContent);
      } else if (activeFolioNote.type === 'month') {
        updateMonthNote(activeFolioNote.id, newContent);
      }
    },
    [activeFolioNote, updateNote, updateWeekNote, updateMonthNote]
  );

  // Responsive Layout detection & mobile horizon state
  const {
    isMobile,
    isCompact,
    activePanel,
    setActivePanel,
    radarCompactView,
    setRadarCompactView,
    isKeyboardOpen,
  } = useResponsiveLayout();

  const [targetWeekKey, setTargetWeekKey] = useState<string | null>(null);
  const deckRef = useRef<HTMLDivElement | null>(null);

  // Dynamic bidirectional window of weeks snapped around current week
  const [calendarWindow, setCalendarWindow] = useState({
    weeksBefore: 26, // starts at ~6 months in the past
    weeksAfter: 52,  // starts at ~12 months in the future
  });

  const centerDate = useMemo(() => new Date(), []);
  const dates = useMemo(() => {
    return generateDateRangeSnapped(
      centerDate,
      calendarWindow.weeksBefore,
      calendarWindow.weeksAfter,
      settings.weekStartsOn
    );
  }, [centerDate, calendarWindow.weeksBefore, calendarWindow.weeksAfter, settings.weekStartsOn]);

  const handleLoadEarlierWeeks = useCallback(() => {
    setCalendarWindow((prev) => ({
      ...prev,
      weeksBefore: prev.weeksBefore + 26,
    }));
  }, []);

  const handleLoadLaterWeeks = useCallback(() => {
    setCalendarWindow((prev) => ({
      ...prev,
      weeksAfter: prev.weeksAfter + 26,
    }));
  }, []);

  const scrollToDate = useCallback(
    (dateString: string) => {
      const targetDate = parseDateKey(dateString);
      if (!isNaN(targetDate.getTime())) {
        const now = new Date();
        const diffDays = Math.round((targetDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        const diffWeeks = Math.floor(diffDays / 7);

        // Auto-expand range if target date is outside current loaded range
        if (diffWeeks < -calendarWindow.weeksBefore) {
          const needed = Math.abs(diffWeeks) + 26;
          setCalendarWindow((prev) => ({ ...prev, weeksBefore: Math.max(prev.weeksBefore, needed) }));
        } else if (diffWeeks > calendarWindow.weeksAfter) {
          const needed = diffWeeks + 26;
          setCalendarWindow((prev) => ({ ...prev, weeksAfter: Math.max(prev.weeksAfter, needed) }));
        }
      }

      setScrollTargetDate({ dateString, key: Date.now() });
    },
    [calendarWindow.weeksBefore, calendarWindow.weeksAfter]
  );

  const handleScrollDeck = useCallback(() => {
    if (!deckRef.current || !isMobile) return;
    const scrollLeft = deckRef.current.scrollLeft;
    const panelWidth = deckRef.current.clientWidth;
    if (panelWidth === 0) return;
    const panelIndex = Math.round(scrollLeft / panelWidth);
    const panels: HorizonPanel[] = ['day', 'week', 'months', 'reflections'];
    const newPanel = panels[panelIndex];
    if (newPanel && newPanel !== activePanel) {
      setActivePanel(newPanel);
    }
  }, [isMobile, activePanel, setActivePanel]);

  const handlePanelChange = useCallback(
    (panel: HorizonPanel) => {
      setActivePanel(panel);
      if (deckRef.current && isMobile) {
        const panels: HorizonPanel[] = ['day', 'week', 'months', 'reflections'];
        const idx = panels.indexOf(panel);
        if (idx !== -1) {
          deckRef.current.scrollTo({
            left: idx * deckRef.current.clientWidth,
            behavior: 'smooth',
          });
        }
      }
    },
    [isMobile, setActivePanel]
  );

  const handleSelectDateFromMonths = useCallback(
    (dateKey: string) => {
      scrollToDate(dateKey);
      if (isMobile) {
        handlePanelChange('day');
      }
    },
    [scrollToDate, isMobile, handlePanelChange]
  );

  const handleOpenWeekScratchPad = useCallback(
    (weekKey: string) => {
      setTargetWeekKey(weekKey);
      handlePanelChange('week');
    },
    [handlePanelChange]
  );

  // Jumps timeline and mobile deck directly to current date (Today)
  const handleJumpToToday = useCallback(() => {
    const todayStr = formatDateKey(new Date());
    scrollToDate(todayStr);
    if (isMobile) {
      handlePanelChange('day');
    }
  }, [scrollToDate, isMobile, handlePanelChange]);

  // Auth Lifecycle: When user authenticates, rehydrate remote calendar and re-center Today.
  // Using requestAnimationFrame ensures the DOM commits the newly populated note heights
  // before calculating the final scroll position, avoiding the "empty-timeline scroll shift".
  const handleAuthSuccess = useCallback(async (user: UserProfile) => {
    localStorage.setItem(STORAGE_KEYS.IS_AUTHENTICATED, 'true');
    setCurrentUser(user);
    setIsAuthModalOpen(false);
    await rehydrateRemoteCalendar();
    requestAnimationFrame(() => {
      handleJumpToToday();
    });
  }, [rehydrateRemoteCalendar, handleJumpToToday]);

  // Fresh-boot Re-centering: If the browser booted with an empty cache (0 notes) and
  // initial remote hydration subsequently populates notes into state, previous weeks expand
  // vertically. We trigger a one-time re-centering so the viewport lands precisely on Today.
  const initialNotesLoadedRef = useRef(false);
  useEffect(() => {
    if (!initialNotesLoadedRef.current && notes.length > 0) {
      initialNotesLoadedRef.current = true;
      requestAnimationFrame(() => {
        handleJumpToToday();
      });
    }
  }, [notes.length, handleJumpToToday]);

  const handleApplyFilter = useCallback((selector: string | null) => {
    const trimmed = selector ? selector.trim() : '';
    const next = trimmed || null;
    setActiveTagSelector(next);
    storage.saveActiveFilter(next);
    setHiddenNewNotesCount(0);
    if (next) {
      setIsFilterBarOpen(true);
    }
  }, []);

  const checkHiddenByActiveFilter = useCallback(
    (content: string) => {
      if (
        activeTagSelector &&
        !matchesSelector(content, false, activeTagSelector, definitions)
      ) {
        setHiddenNewNotesCount((c) => c + 1);
        setIsFilterBarOpen(true);
      }
    },
    [activeTagSelector, definitions]
  );

  const handleAddNoteWithFilterCheck = useCallback(
    (content: string, parentDates: string[], colorTag?: string) => {
      addNote(content, parentDates, colorTag);
      checkHiddenByActiveFilter(content);
    },
    [addNote, checkHiddenByActiveFilter]
  );

  const handleAddWeekNoteWithFilterCheck = useCallback(
    (content: string, parentWeeks: string[], colorTag?: string) => {
      addWeekNote(content, parentWeeks, colorTag);
      checkHiddenByActiveFilter(content);
    },
    [addWeekNote, checkHiddenByActiveFilter]
  );

  const handleAddMonthNoteWithFilterCheck = useCallback(
    (content: string, parentMonths: string[], colorTag?: string) => {
      addMonthNote(content, parentMonths, colorTag);
      checkHiddenByActiveFilter(content);
    },
    [addMonthNote, checkHiddenByActiveFilter]
  );

  const handleAddQuickNote = useCallback(
    (date: string, text: string, parentDates?: string[], colorTag?: string) => {
      handleAddNoteWithFilterCheck(text, parentDates || [date], colorTag);
    },
    [handleAddNoteWithFilterCheck]
  );

  const allNotesForFilter = useMemo(
    () => [...notes, ...weekNotes, ...monthNotes],
    [notes, weekNotes, monthNotes]
  );

  const filterMatchCount = useMemo(() => {
    if (!activeTagSelector) return 0;
    let count = 0;
    for (const n of allNotesForFilter) {
      if (!settings.showStruckItems && n.isStruck) continue;
      if (matchesSelector(n.content, n.isStruck, activeTagSelector, definitions)) {
        count++;
      }
    }
    return count;
  }, [allNotesForFilter, activeTagSelector, settings.showStruckItems, definitions]);

  const weekBlocksForJump = useMemo(
    () => groupDatesIntoWeeks(dates, settings.weekStartsOn),
    [dates, settings.weekStartsOn]
  );

  const handleJumpToWeekFromSearch = useCallback(
    (weekKey: string) => {
      if (isMobile) {
        handleOpenWeekScratchPad(weekKey);
        return;
      }
      const matchBlock = weekBlocksForJump.find((b) => b.weekKey === weekKey);
      if (matchBlock) {
        scrollToDate(matchBlock.startDate.dateString);
        return;
      }
      // Fallback for ISO week outside current loaded window: estimate Jan 4 + week offset
      const m = /^(\d{4})-W(\d{2})$/.exec(weekKey);
      if (m) {
        const year = Number(m[1]);
        const weekNum = Number(m[2]);
        const jan4 = new Date(year, 0, 4);
        const target = new Date(jan4);
        target.setDate(jan4.getDate() + (weekNum - 1) * 7);
        scrollToDate(formatDateKey(target));
      }
    },
    [isMobile, handleOpenWeekScratchPad, weekBlocksForJump, scrollToDate]
  );

  const handleJumpToMonthFromSearch = useCallback(
    (monthKey: string) => {
      if (isMobile) {
        setTargetMonthKey(monthKey);
        handlePanelChange('reflections');
        return;
      }
      setIsSidebarOpen(true);
      scrollToDate(`${monthKey}-15`);
    },
    [isMobile, handlePanelChange, scrollToDate]
  );

  const handleCloseTool = useCallback(() => {
    updateSettings({ activeTool: 'select' });
  }, [updateSettings]);

  const handleJumpToDateRequested = useCallback(
    (d: string) => {
      scrollToDate(d);
    },
    [scrollToDate]
  );

  // Global hotkeys (Undo/Redo, Tool switching, navigation)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger when typing in inputs/textareas or contenteditable elements
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (['INPUT', 'TEXTAREA'].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }

      const isMod = e.metaKey || e.ctrlKey;

      // Search / Command Palette: Cmd+K / Ctrl+K
      if (isMod && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
        return;
      }

      // Undo: Cmd+Z / Ctrl+Z (without shift)
      if (isMod && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }

      // Redo: Cmd+Shift+Z / Ctrl+Shift+Z or Ctrl+Y
      if (
        (isMod && (e.key === 'z' || e.key === 'Z') && e.shiftKey) ||
        (isMod && (e.key === 'y' || e.key === 'Y'))
      ) {
        e.preventDefault();
        redo();
        return;
      }

      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        handleJumpToToday();
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
      } else if (e.key === 'v' || e.key === 'V') {
        updateSettings({ activeTool: 'select' });
      } else if (e.key === 'p' || e.key === 'P') {
        updateSettings({ activeTool: 'pencil' });
      } else if (e.key === 'a' || e.key === 'A') {
        updateSettings({ activeTool: 'arrow' });
      } else if (e.key === 'e' || e.key === 'E') {
        updateSettings({ activeTool: 'eraser' });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [updateSettings, undo, redo]);

  return (
    // Invariant: Root container strictly uses h-full w-full (never h-screen / 100vh) to prevent
    // mobile browser URL bar expansion from overflowing the viewport and causing window-level scrolling.
    // The Header is a rigid flex sibling (flex-none) anchored above the flex-1 min-h-0 deck.
    <div
      data-theme={settings.themeMode || 'lupine'}
      className="flex flex-col h-full w-full overflow-hidden bg-[var(--canvas-bg)] text-[var(--ink-primary)]"
    >
      {/* Top Analog Header Bar */}
      <Header
        settings={settings}
        onUpdateSettings={updateSettings}
        onJumpToToday={handleJumpToToday}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        onOpenAddNote={() => setIsAddNoteOpen(true)}
        onExportBackup={exportBackup}
        onImportBackup={importBackupFile}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        onForceSync={forceSync}
        currentUser={currentUser}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenAccountSettings={() => setIsAccountSettingsOpen(true)}
        onOpenTagSettings={() => setIsTagSettingsOpen(true)}
        onOpenSearch={() => setIsSearchOpen(true)}
        activeFilter={activeTagSelector}
        isFilterBarOpen={isFilterBarOpen}
        onToggleFilterBar={() => setIsFilterBarOpen((prev) => !prev)}
        onClearFilter={() => handleApplyFilter(null)}
        onLogout={handleLogout}
        isMobile={isMobile}
      />

      {/* Toggleable Tag Filter Bar (Desktop & Mobile) */}
      <FilterBar
        isOpen={isFilterBarOpen}
        activeFilter={activeTagSelector}
        onChangeFilter={handleApplyFilter}
        onCloseBar={() => setIsFilterBarOpen(false)}
        allNotes={allNotesForFilter}
        matchCount={filterMatchCount}
        showStruckItems={settings.showStruckItems}
        onShowStruckItems={() => updateSettings({ showStruckItems: true })}
        hiddenNewNotesCount={hiddenNewNotesCount}
        onDismissHiddenNotice={() => setHiddenNewNotesCount(0)}
      />

      {/* Main Container: Mobile Horizon Deck OR Desktop/Laptop Roll */}
      {isMobile ? (
        <div className="flex-1 min-h-0 relative flex flex-col overflow-hidden">
          {/* Mobile Horizon Deck: 4 Horizontal Panning Surfaces with CSS Scroll-Snap */}
          <div
            ref={deckRef}
            onScroll={handleScrollDeck}
            className="flex-1 min-h-0 w-full flex overflow-x-auto overflow-y-hidden select-none scroll-smooth pb-14"
            style={{
              scrollSnapType: 'x mandatory',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            {/* Panel 0: Day Timeline */}
            <section
              className="w-full flex-none h-full flex flex-col overflow-hidden"
              style={{ scrollSnapAlign: 'start', minWidth: '100%' }}
            >
              <VerticalCalendar
                dates={dates}
                notes={notes}
                weekNotes={weekNotes}
                drawings={drawings}
                circledDates={circledDates}
                settings={settings}
                onLoadEarlierWeeks={handleLoadEarlierWeeks}
                onLoadLaterWeeks={handleLoadLaterWeeks}
                onToggleStrike={toggleStrikeNote}
                onRemoveNote={removeNote}
                onUpdateNote={updateNote}
                onAcceptNoteRevision={acceptNoteRevision}
                onReorderNotes={reorderNotes}
                onMoveNoteToDate={moveNoteToDate}
                onMoveNoteScope={moveNoteScope}
                onAddQuickNote={handleAddQuickNote}
                onAddWeekNote={handleAddWeekNoteWithFilterCheck}
                onToggleStrikeWeekNote={toggleStrikeWeekNote}
                onRemoveWeekNote={removeWeekNote}
                onUpdateWeekNote={updateWeekNote}
                onReorderWeekNotes={reorderWeekNotes}
                onMoveWeekNoteToWeek={moveWeekNoteToWeek}
                onAddDrawing={addDrawing}
                onRemoveDrawing={removeDrawing}
                onRemoveDrawings={removeDrawings}
                onToggleCircleDate={toggleCircleDate}
                onCycleCircleColor={cycleCircleColor}
                onCloseTool={() => updateSettings({ activeTool: 'select' })}
                onJumpToDateRequested={(d) => scrollToDate(d)}
                scrollTargetDate={scrollTargetDate}
                scrollRef={scrollRef}
                hideWeekPanel={true}
                onOpenWeekScratchPad={handleOpenWeekScratchPad}
                activeFilter={activeTagSelector}
              />
            </section>

            {/* Panel 1: Week Scratch Pad */}
            <section
              className="w-full flex-none h-full flex flex-col overflow-hidden"
              style={{ scrollSnapAlign: 'start', minWidth: '100%' }}
            >
              <StandaloneWeekRoll
                dates={dates}
                weekNotes={weekNotes}
                settings={settings}
                onAddWeekNote={handleAddWeekNoteWithFilterCheck}
                onToggleStrikeWeekNote={toggleStrikeWeekNote}
                onRemoveWeekNote={removeWeekNote}
                onUpdateWeekNote={updateWeekNote}
                onAcceptNoteRevision={acceptNoteRevision}
                onReorderWeekNotes={reorderWeekNotes}
                onMoveWeekNoteToWeek={moveWeekNoteToWeek}
                onMoveNoteScope={moveNoteScope}
                onJumpToDateRequested={(d) => {
                  scrollToDate(d);
                  handlePanelChange('day');
                }}
                scrollTargetWeekKey={targetWeekKey}
                onLoadEarlierWeeks={handleLoadEarlierWeeks}
                onLoadLaterWeeks={handleLoadLaterWeeks}
                activeFilter={activeTagSelector}
              />
            </section>

            {/* Panel 2: Continuous Months */}
            <section
              className="w-full flex-none h-full flex flex-col overflow-hidden"
              style={{ scrollSnapAlign: 'start', minWidth: '100%' }}
            >
              <div className="flex-1 overflow-hidden flex justify-center">
                <JigsawMonthGrid
                  onSelectDate={handleSelectDateFromMonths}
                  notes={notes}
                  monthNotes={monthNotes}
                  drawings={drawings}
                  circledDates={circledDates}
                  weekStartsOn={settings.weekStartsOn}
                  onJumpToToday={handleJumpToToday}
                  onAddMonthNote={handleAddMonthNoteWithFilterCheck}
                  onToggleStrikeMonthNote={toggleStrikeMonthNote}
                  onRemoveMonthNote={removeMonthNote}
                  onUpdateMonthNote={updateMonthNote}
                  onAcceptNoteRevision={acceptNoteRevision}
                  onReorderMonthNotes={reorderMonthNotes}
                  onMoveMonthNoteToMonth={moveMonthNoteToMonth}
                  onMoveNoteScope={moveNoteScope}
                  scrollTargetDate={scrollTargetDate}
                  onAddDrawing={addDrawing}
                  onRemoveDrawing={removeDrawing}
                  onRemoveDrawings={removeDrawings}
                  onToggleCircleDate={toggleCircleDate}
                  onCycleCircleColor={cycleCircleColor}
                  settings={settings}
                  isCompact={true}
                  compactView="grid"
                  activeFilter={activeTagSelector}
                  className="w-full max-w-[340px] border-none bg-transparent"
                />
              </div>
            </section>

            {/* Panel 3: Monthly Reflections */}
            <section
              className="w-full flex-none h-full flex flex-col overflow-hidden"
              style={{ scrollSnapAlign: 'start', minWidth: '100%' }}
            >
              <StandaloneMonthReflectionsRoll
                monthNotes={monthNotes}
                settings={settings}
                targetMonthKey={targetMonthKey}
                onAddMonthNote={handleAddMonthNoteWithFilterCheck}
                onToggleStrikeMonthNote={toggleStrikeMonthNote}
                onRemoveMonthNote={removeMonthNote}
                onUpdateMonthNote={updateMonthNote}
                onAcceptNoteRevision={acceptNoteRevision}
                activeFilter={activeTagSelector}
              />
            </section>
          </div>

          {/* Tactile Bottom Horizon Slider */}
          <HorizonSlider
            activePanel={activePanel}
            onChangePanel={handlePanelChange}
            isKeyboardOpen={isKeyboardOpen}
          />
        </div>
      ) : (
        /* Desktop & Laptop Layout: Infinite Vertical Roll (Left) + Months (Right) */
        <div className="flex-1 min-h-0 relative flex overflow-hidden">
          {/* Infinite Vertical Calendar View */}
          <main className="flex-1 relative flex flex-col overflow-hidden min-w-0">
            <VerticalCalendar
              dates={dates}
              notes={notes}
              weekNotes={weekNotes}
              drawings={drawings}
              circledDates={circledDates}
              settings={settings}
              onLoadEarlierWeeks={handleLoadEarlierWeeks}
              onLoadLaterWeeks={handleLoadLaterWeeks}
              onToggleStrike={toggleStrikeNote}
              onRemoveNote={removeNote}
              onUpdateNote={updateNote}
              onAcceptNoteRevision={acceptNoteRevision}
              onReorderNotes={reorderNotes}
              onMoveNoteToDate={moveNoteToDate}
              onMoveNoteScope={moveNoteScope}
              onAddQuickNote={handleAddQuickNote}
              onAddWeekNote={handleAddWeekNoteWithFilterCheck}
              onToggleStrikeWeekNote={toggleStrikeWeekNote}
              onRemoveWeekNote={removeWeekNote}
              onUpdateWeekNote={updateWeekNote}
              onReorderWeekNotes={reorderWeekNotes}
              onMoveWeekNoteToWeek={moveWeekNoteToWeek}
              onAddDrawing={addDrawing}
              onRemoveDrawing={removeDrawing}
              onRemoveDrawings={removeDrawings}
              onToggleCircleDate={toggleCircleDate}
              onCycleCircleColor={cycleCircleColor}
              onCloseTool={handleCloseTool}
              onJumpToDateRequested={handleJumpToDateRequested}
              scrollTargetDate={scrollTargetDate}
              scrollRef={scrollRef}
              hideWeekPanel={false}
              onOpenFolio={handleOpenFolio}
              activeFilter={activeTagSelector}
            />
          </main>

          {/* Continuous Months Calendar & Reflections */}
          {isSidebarOpen && (
            <JigsawMonthGrid
              onSelectDate={(dateKey) => scrollToDate(dateKey)}
              notes={notes}
              monthNotes={monthNotes}
              drawings={drawings}
              circledDates={circledDates}
              weekStartsOn={settings.weekStartsOn}
              onJumpToToday={handleJumpToToday}
              onAddMonthNote={handleAddMonthNoteWithFilterCheck}
              onToggleStrikeMonthNote={toggleStrikeMonthNote}
              onRemoveMonthNote={removeMonthNote}
              onUpdateMonthNote={updateMonthNote}
              onAcceptNoteRevision={acceptNoteRevision}
              onReorderMonthNotes={reorderMonthNotes}
              onMoveMonthNoteToMonth={moveMonthNoteToMonth}
              onMoveNoteScope={moveNoteScope}
              scrollTargetDate={scrollTargetDate}
              onAddDrawing={addDrawing}
              onRemoveDrawing={removeDrawing}
              onRemoveDrawings={removeDrawings}
              onToggleCircleDate={toggleCircleDate}
              onCycleCircleColor={cycleCircleColor}
              settings={settings}
              isCompact={isCompact}
              compactView={radarCompactView}
              onCompactViewChange={setRadarCompactView}
              onOpenFolio={handleOpenFolio}
              activeFilter={activeTagSelector}
            />
          )}
        </div>
      )}

      {/* Add Note Modal */}
      <AddNoteModal
        isOpen={isAddNoteOpen}
        onClose={() => setIsAddNoteOpen(false)}
        onSave={(content, parentDates, colorTag) =>
          handleAddNoteWithFilterCheck(content, parentDates, colorTag)
        }
      />

      {/* Distraction-Free Note Folio Modal */}
      {activeFolioNote && (
        <NoteFolioModal
          key={activeFolioNote.id}
          isOpen={Boolean(activeFolioNote)}
          onClose={() => setActiveFolioNote(null)}
          initialContent={activeFolioNote.content}
          title={activeFolioNote.title}
          subtitle={activeFolioNote.subtitle}
          onSave={handleSaveFolio}
        />
      )}

      {/* Auth & Migration Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
        unclaimedCount={unclaimedCount}
        isFirstSetup={isFirstSetup}
      />

      {/* Account & Security Settings Modal */}
      <AccountSettingsModal
        isOpen={isAccountSettingsOpen}
        onClose={() => setIsAccountSettingsOpen(false)}
        currentUser={currentUser}
        onOpenTagSettings={() => setIsTagSettingsOpen(true)}
      />

      {/* Tag Prototypes & Stationery Settings Modal */}
      <TagSettingsModal
        isOpen={isTagSettingsOpen}
        onClose={() => setIsTagSettingsOpen(false)}
        onDefinitionsUpdated={refreshDefinitions}
      />

      {/* Command Palette & Search / Filter Modal (⌘K) */}
      <CommandPaletteModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        notes={notes}
        weekNotes={weekNotes}
        monthNotes={monthNotes}
        activeFilter={activeTagSelector}
        onApplyFilter={handleApplyFilter}
        onJumpToDate={scrollToDate}
        onJumpToWeek={handleJumpToWeekFromSearch}
        onJumpToMonth={handleJumpToMonthFromSearch}
        onOpenFolio={handleOpenFolio}
      />
    </div>
  );
}

export default App;
