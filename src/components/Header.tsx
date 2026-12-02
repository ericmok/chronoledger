import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar as CalendarIcon,
  MoveRight as ArrowIcon,
  PenTool,
  MousePointer,
  Eraser,
  Compass,
  Eye,
  EyeOff,
  Download,
  Upload,
  Undo,
  Redo,
  Database,
  RefreshCw,
  User,
  LogOut,
  X,
  Tag as TagIcon,
  Search,
  Filter,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import type { CalendarSettings, DrawingTool } from '../types/calendar';
import type { UserProfile } from '../services/auth';

interface HeaderProps {
  settings: CalendarSettings;
  onUpdateSettings: (partial: Partial<CalendarSettings>) => void;
  onJumpToToday: () => void;
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  onOpenAddNote: () => void;
  onExportBackup?: () => void;
  onImportBackup?: (file: File) => Promise<boolean>;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  syncStatus?: 'synced' | 'syncing' | 'offline';
  lastSyncedAt?: string | null;
  onForceSync?: () => void;
  currentUser?: UserProfile | null;
  onOpenAuthModal?: () => void;
  onOpenAccountSettings?: () => void;
  onOpenTagSettings?: () => void;
  onOpenSearch?: () => void;
  activeFilter?: string | null;
  isFilterBarOpen?: boolean;
  onToggleFilterBar?: () => void;
  onClearFilter?: () => void;
  onLogout?: () => void;
  isMobile?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  onUpdateSettings,
  onJumpToToday,
  isSidebarOpen,
  onToggleSidebar,
  onOpenAddNote,
  onExportBackup,
  onImportBackup,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  syncStatus,
  lastSyncedAt,
  onForceSync,
  currentUser,
  onOpenAuthModal,
  onOpenAccountSettings,
  onOpenTagSettings,
  onOpenSearch,
  activeFilter,
  isFilterBarOpen = false,
  onToggleFilterBar,
  onLogout,
  isMobile = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const isLupine = settings.themeMode !== 'paper';

  const tools: { id: DrawingTool; label: string; icon: React.ReactNode; shortcut: string; hint: string }[] = [
    { id: 'select', label: 'Select / Notes', icon: <MousePointer className="w-4 h-4" />, shortcut: 'V', hint: 'Browse and edit typed notes' },
    { id: 'pencil', label: 'Pencil', icon: <PenTool className="w-4 h-4" />, shortcut: 'P', hint: 'Pencil: Sketch freely in margins and notes' },
    { id: 'arrow', label: 'Timeline Arrow', icon: <ArrowIcon className="w-4 h-4" />, shortcut: 'A', hint: 'Timeline Arrow: Drag between two dates to link them' },
    { id: 'eraser', label: 'Eraser', icon: <Eraser className="w-4 h-4" />, shortcut: 'E', hint: 'Eraser: Paint over pencil strokes to erase them' },
  ];

  const inkColors = isLupine
    ? [
        { name: 'Cobalt Blue', hex: '#3264EB' },
        { name: 'Lupine Violet', hex: '#5E49B0' },
        { name: 'Heather Lavender', hex: '#B378B1' },
        { name: 'Obsidian Slate', hex: '#212121' },
      ]
    : [
        { name: 'Graphite', hex: '#2B2C30' },
        { name: 'Red Pencil', hex: '#D23B38' },
        { name: 'Cobalt Ink', hex: '#1D4ED8' },
        { name: 'Amber Marker', hex: '#D97706' },
      ];

  useEffect(() => {
    if (!isMenuOpen || isMobile) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMenuOpen, isMobile]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportBackup) {
      const success = await onImportBackup(file);
      if (success) {
        alert('Backup successfully restored!');
      } else {
        alert('Failed to restore backup. Please verify the JSON file format.');
      }
      e.target.value = '';
    }
  };

  const closeMenu = () => setIsMenuOpen(false);

  const renderMenuBody = () => (
    <div className="flex flex-col gap-3 text-xs font-mono text-ink">
      {/* 1. Account */}
      <div className="space-y-1.5">
        <div className="px-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
          Account
        </div>
        <div className="p-2.5 rounded-btn border border-canvas-border bg-canvas-subtle space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <User className="w-3.5 h-3.5 text-accent shrink-0" />
              {currentUser ? (
                <span className="font-medium truncate" title={currentUser.email}>
                  {currentUser.email}
                </span>
              ) : (
                <span className="text-ink-secondary truncate">Guest Mode</span>
              )}
            </div>
            {currentUser ? (
              onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    closeMenu();
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-ink-secondary hover:text-accent font-medium cursor-pointer shrink-0"
                  title="Sign out of account"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out</span>
                </button>
              )
            ) : (
              onOpenAuthModal && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenAuthModal();
                    closeMenu();
                  }}
                  className="text-[11px] font-bold text-accent hover:underline cursor-pointer shrink-0"
                >
                  Sign In
                </button>
              )
            )}
          </div>

          {currentUser && onOpenAccountSettings && (
            <button
              type="button"
              onClick={() => {
                onOpenAccountSettings();
                closeMenu();
              }}
              className="w-full flex items-center justify-between px-2 py-1.5 rounded-btn border border-canvas-border bg-canvas hover:bg-canvas-subtle-hover text-ink transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-accent" />
                <span>Account &amp; API Tokens</span>
              </span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Preferences */}
      <div className="space-y-1.5">
        <div className="px-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
          Preferences
        </div>
        <div className="space-y-1.5">
          {/* Theme Selector */}
          <div className="flex items-center justify-between p-2 rounded-btn border border-canvas-border bg-canvas-subtle">
            <span className="text-[11px] font-medium text-ink-secondary">Theme</span>
            <div className="flex items-center gap-1 p-0.5 rounded-btn bg-canvas border border-canvas-border">
              <button
                type="button"
                onClick={() => onUpdateSettings({ themeMode: 'lupine' })}
                className={`px-2 py-0.5 rounded-badge text-[11px] transition-colors cursor-pointer ${
                  isLupine
                    ? 'bg-accent text-accent-fg font-bold'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Lupine
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ themeMode: 'paper' })}
                className={`px-2 py-0.5 rounded-badge text-[11px] transition-colors cursor-pointer ${
                  !isLupine
                    ? 'bg-accent text-accent-fg font-bold'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Paper
              </button>
            </div>
          </div>

          {/* Week Start Selector */}
          <div className="flex items-center justify-between p-2 rounded-btn border border-canvas-border bg-canvas-subtle">
            <span className="text-[11px] font-medium text-ink-secondary">Week Starts</span>
            <div className="flex items-center gap-1 p-0.5 rounded-btn bg-canvas border border-canvas-border">
              <button
                type="button"
                onClick={() => onUpdateSettings({ weekStartsOn: 0 })}
                className={`px-2 py-0.5 rounded-badge text-[11px] transition-colors cursor-pointer ${
                  settings.weekStartsOn === 0
                    ? 'bg-accent text-accent-fg font-bold'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Sun
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ weekStartsOn: 1 })}
                className={`px-2 py-0.5 rounded-badge text-[11px] transition-colors cursor-pointer ${
                  settings.weekStartsOn === 1
                    ? 'bg-accent text-accent-fg font-bold'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Mon
              </button>
            </div>
          </div>

          {/* Drawing Ink Color (Mobile helper when drawing tool active) */}
          {isMobile && settings.activeTool !== 'select' && settings.activeTool !== 'eraser' && (
            <div className="flex items-center justify-between p-2 rounded-btn border border-canvas-border bg-canvas-subtle">
              <span className="text-[11px] text-ink-secondary">Ink Color</span>
              <div className="flex items-center gap-2">
                {inkColors.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => onUpdateSettings({ inkColor: c.hex })}
                    className={`w-4 h-4 rounded-badge transition-transform cursor-pointer ${
                      settings.inkColor === c.hex
                        ? 'scale-115 ring-1 ring-accent border border-ink'
                        : 'opacity-70'
                    }`}
                    style={{ backgroundColor: c.hex }}
                    title={c.name}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Tag Prototypes & Stationery Settings */}
          {onOpenTagSettings && (
            <button
              type="button"
              onClick={() => {
                onOpenTagSettings();
                closeMenu();
              }}
              className="w-full flex items-center justify-between p-2 rounded-btn border border-canvas-border bg-canvas hover:bg-canvas-subtle-hover transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 font-medium">
                <TagIcon className="w-3.5 h-3.5 text-accent" />
                <span>Tags &amp; Stationery</span>
              </span>
            </button>
          )}

          {/* Mobile Undo / Redo */}
          {isMobile && (onUndo || onRedo) && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUndo?.()}
                disabled={!canUndo}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-btn border border-canvas-border bg-canvas disabled:opacity-40 cursor-pointer"
              >
                <Undo className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={() => onRedo?.()}
                disabled={!canRedo}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-btn border border-canvas-border bg-canvas disabled:opacity-40 cursor-pointer"
              >
                <Redo className="w-3.5 h-3.5" />
                <span>Redo</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 3. Data & Sync */}
      {(syncStatus || onExportBackup || onImportBackup) && (
        <div className="space-y-1.5">
          <div className="px-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-secondary">
            Data &amp; Sync
          </div>
          <div className="p-2.5 rounded-btn border border-canvas-border bg-canvas-subtle space-y-2">
            {syncStatus && (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 text-ink-secondary min-w-0">
                  {syncStatus === 'syncing' ? (
                    <RefreshCw className="w-3 h-3 text-accent animate-spin shrink-0" />
                  ) : (
                    <Database className="w-3 h-3 text-accent shrink-0" />
                  )}
                  <span className="truncate">
                    {!currentUser
                      ? 'Local browser storage'
                      : syncStatus === 'synced'
                      ? `Synced${lastSyncedAt ? ` · ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`
                      : syncStatus === 'syncing'
                      ? 'Syncing to SQLite...'
                      : 'Offline (saved locally)'}
                  </span>
                </div>
                {currentUser && onForceSync && (
                  <button
                    type="button"
                    onClick={onForceSync}
                    className="px-1.5 py-0.5 rounded-badge border border-canvas-border bg-canvas hover:bg-canvas-subtle-hover text-ink text-[10px] cursor-pointer shrink-0"
                    title="Sync changes now"
                  >
                    Sync
                  </button>
                )}
              </div>
            )}

            {(onExportBackup || onImportBackup) && (
              <div className={`flex items-center gap-2 ${syncStatus ? 'pt-1.5 border-t border-canvas-border/70' : ''}`}>
                {onExportBackup && (
                  <button
                    type="button"
                    onClick={() => {
                      onExportBackup();
                      closeMenu();
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-btn border border-canvas-border bg-canvas hover:bg-canvas-subtle-hover text-ink-secondary hover:text-ink cursor-pointer transition-colors"
                    title="Download full JSON backup of notes & drawings"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export</span>
                  </button>
                )}
                {onImportBackup && (
                  <button
                    type="button"
                    onClick={() => {
                      fileInputRef.current?.click();
                      closeMenu();
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-btn border border-canvas-border bg-canvas hover:bg-canvas-subtle-hover text-ink-secondary hover:text-ink cursor-pointer transition-colors"
                    title="Import JSON backup file"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );

  const hasSyncAlert = Boolean(currentUser && syncStatus && syncStatus !== 'synced');

  return (
    // Rigid flex sibling header. flex-none ensures exactly 48px height.
    <header className="flex-none shrink-0 w-full z-30 h-12 border-b border-canvas-border bg-canvas/95 backdrop-blur-sm text-ink px-3 sm:px-4 flex items-center justify-between gap-2 transition-colors">
      {/* Unconditionally mounted file input for JSON import */}
      {onImportBackup && (
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          onChange={handleFileChange}
          className="hidden"
        />
      )}

      {/* Left: Branding, Today & New */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-2 text-sm sm:text-base font-bold tracking-tight text-ink font-ui">
          <span className="w-2.5 h-2.5 rounded-full bg-accent shrink-0" />
          <span className="hidden sm:inline">ChronoLedger</span>
        </div>

        <button
          type="button"
          onClick={onJumpToToday}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-medium rounded-btn border border-canvas-border bg-canvas-subtle hover:bg-canvas-subtle-hover text-ink transition-colors cursor-pointer"
          title="Jump to current date"
        >
          <Compass className="w-3.5 h-3.5 text-accent" />
          <span>Today</span>
        </button>

        <button
          type="button"
          onClick={onOpenAddNote}
          className="flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-medium rounded-btn bg-accent hover:bg-accent-hover text-accent-fg transition-colors cursor-pointer"
          title="Create new note"
        >
          <span>+ New</span>
        </button>
      </div>

      {/* Mobile Compact Tool Switcher */}
      <div className="flex md:hidden items-center gap-1 shrink-0 font-mono">
        <button
          type="button"
          onClick={() => {
            const order: DrawingTool[] = ['select', 'pencil', 'arrow', 'eraser'];
            const nextIdx = (order.indexOf(settings.activeTool) + 1) % order.length;
            onUpdateSettings({ activeTool: order[nextIdx] });
          }}
          className={`flex items-center gap-1 px-2 py-1 text-xs font-mono font-medium rounded-btn transition-all border cursor-pointer ${
            settings.activeTool !== 'select'
              ? 'bg-accent text-accent-fg border-accent'
              : 'bg-canvas-subtle text-ink border-canvas-border'
          }`}
          title={`Active tool: ${settings.activeTool} (Tap to change)`}
        >
          {tools.find((t) => t.id === settings.activeTool)?.icon}
          {settings.activeTool !== 'select' && settings.activeTool !== 'eraser' && (
            <span
              className="w-2 h-2 rounded-badge border border-white/50 shrink-0 ml-0.5"
              style={{ backgroundColor: settings.inkColor }}
            />
          )}
        </button>
      </div>

      {/* Desktop Center: Drawing Tools & Undo/Redo */}
      <div className="hidden md:flex items-center gap-2 shrink-0">
        <div className="flex items-center gap-1 p-0.5 border border-canvas-border bg-canvas-subtle rounded-btn text-xs font-ui">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onUpdateSettings({ activeTool: t.id })}
              className={`flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-btn transition-colors cursor-pointer border ${
                settings.activeTool === t.id
                  ? 'bg-accent text-accent-fg border-accent'
                  : 'text-ink-secondary hover:text-ink hover:bg-canvas-subtle-hover border-transparent'
              }`}
              title={`${t.label} (${t.shortcut}) — ${t.hint}`}
            >
              {t.icon}
              <span className="text-[11px] font-bold">{t.shortcut}</span>
              <span className="hidden xl:inline text-[11px]">{t.id}</span>
            </button>
          ))}

          {/* Color Palette (visible when drawing tool active) */}
          {settings.activeTool !== 'select' && settings.activeTool !== 'eraser' && (
            <div className="flex items-center gap-1 pl-1.5 ml-1 border-l border-canvas-border">
              {inkColors.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => onUpdateSettings({ inkColor: c.hex })}
                  className={`w-3.5 h-3.5 rounded-badge border transition-transform cursor-pointer ${
                    settings.inkColor === c.hex
                      ? 'scale-110 border-ink ring-1 ring-accent'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.name}
                />
              ))}
            </div>
          )}
        </div>

        {(onUndo || onRedo) && (
          <div className="flex items-center gap-0.5 p-0.5 border border-canvas-border bg-canvas-subtle rounded-btn shrink-0">
            {onUndo && (
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                className={`flex items-center gap-1 px-1.5 py-1 text-xs rounded-btn transition-colors ${
                  canUndo
                    ? 'text-ink hover:bg-canvas-subtle-hover cursor-pointer'
                    : 'text-ink-strike opacity-35 cursor-not-allowed'
                }`}
                title="Undo (⌘Z)"
              >
                <Undo className="w-3.5 h-3.5" />
                <span className="hidden xl:inline text-[10px] font-mono">Undo</span>
              </button>
            )}
            {onRedo && (
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                className={`flex items-center gap-1 px-1.5 py-1 text-xs rounded-btn transition-colors ${
                  canRedo
                    ? 'text-ink hover:bg-canvas-subtle-hover cursor-pointer'
                    : 'text-ink-strike opacity-35 cursor-not-allowed'
                }`}
                title="Redo (⌘⇧Z)"
              >
                <Redo className="w-3.5 h-3.5" />
                <span className="hidden xl:inline text-[10px] font-mono">Redo</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: High-Frequency View Controls + Sign In (if logged out) + Unified Menu */}
      <div className="flex items-center gap-1.5 shrink-0 font-mono">
        {/* Search Trigger */}
        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            className="flex items-center gap-1.5 px-2 py-1 text-xs font-mono border border-canvas-border bg-canvas-subtle hover:bg-canvas-subtle-hover text-ink rounded-btn transition-colors cursor-pointer"
            title="Search notes or filter tags (⌘K)"
          >
            <Search className="w-3.5 h-3.5 text-accent" />
            <span className="hidden lg:inline">Search</span>
            <span className="hidden xl:inline text-[10px] px-1 py-0.2 border border-canvas-border bg-canvas rounded-badge text-ink-secondary">
              ⌘K
            </span>
          </button>
        )}

        {/* Filter Bar Toggle */}
        {onToggleFilterBar && (
          <button
            type="button"
            onClick={onToggleFilterBar}
            className={`relative flex items-center gap-1.5 px-2 py-1 text-xs font-mono border rounded-btn transition-colors cursor-pointer ${
              activeFilter
                ? 'border-accent bg-accent/15 text-accent font-semibold'
                : isFilterBarOpen
                ? 'border-canvas-border-strong bg-canvas-subtle-hover text-ink'
                : 'border-canvas-border bg-canvas-subtle hover:bg-canvas-subtle-hover text-ink-secondary hover:text-ink'
            }`}
            title={activeFilter ? `Active filter: ${activeFilter}` : 'Filter notes by tag'}
            aria-pressed={isFilterBarOpen || Boolean(activeFilter)}
          >
            <Filter className="w-3.5 h-3.5 text-accent" />
            <span className="hidden lg:inline">Filter</span>
            {activeFilter && (
              <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
            )}
          </button>
        )}

        {/* Toggle Show Struck / Ledger View */}
        <button
          type="button"
          onClick={() => onUpdateSettings({ showStruckItems: !settings.showStruckItems })}
          className="p-1.5 border border-canvas-border bg-canvas-subtle text-ink-secondary hover:text-ink hover:bg-canvas-subtle-hover rounded-btn transition-colors cursor-pointer"
          title={settings.showStruckItems ? 'Showing struck items' : 'Hiding struck items'}
        >
          {settings.showStruckItems ? (
            <Eye className="w-4 h-4 text-accent" />
          ) : (
            <EyeOff className="w-4 h-4 text-ink-strike" />
          )}
        </button>

        {/* Continuous Month Calendar Toggle (Desktop) */}
        <button
          type="button"
          onClick={onToggleSidebar}
          className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-medium rounded-btn border transition-colors cursor-pointer ${
            isSidebarOpen
              ? 'bg-accent text-accent-fg border-accent'
              : 'bg-canvas-subtle hover:bg-canvas-subtle-hover text-ink border-canvas-border'
          }`}
          title="Toggle Continuous Month Calendar"
        >
          <CalendarIcon className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Months</span>
        </button>

        {/* Sign In button only shown when logged out */}
        {!currentUser && onOpenAuthModal && (
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-mono font-medium border border-accent bg-accent text-accent-fg hover:bg-accent-hover rounded-btn transition-colors cursor-pointer"
            title="Sign in or register"
          >
            <User className="w-3.5 h-3.5 text-accent-fg shrink-0" />
            <span>Sign In</span>
          </button>
        )}

        {/* Unified Settings / Account / Database Menu Trigger */}
        <div ref={menuContainerRef} className="relative">
          <button
            type="button"
            onClick={() => setIsMenuOpen((prev) => !prev)}
            className={`relative p-1.5 border rounded-btn transition-colors cursor-pointer ${
              isMenuOpen
                ? 'border-accent bg-canvas-subtle-hover text-ink'
                : 'border-canvas-border bg-canvas-subtle hover:bg-canvas-subtle-hover text-ink-secondary hover:text-ink'
            }`}
            title="Settings, Account & Backups"
            aria-expanded={isMenuOpen}
            aria-label="Open menu"
          >
            <Settings className="w-4 h-4" />
            {hasSyncAlert && (
              <span
                className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent ${
                  syncStatus === 'syncing' ? 'animate-pulse' : ''
                }`}
              />
            )}
          </button>

          {/* Desktop Dropdown Popover */}
          {isMenuOpen && !isMobile && (
            <div className="absolute right-0 top-full mt-1.5 w-72 bg-canvas border border-canvas-border-strong rounded-box shadow-2xl p-3 z-50 animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-canvas-border">
                <span className="font-ui font-bold text-xs text-ink flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-accent" />
                  <span>Settings &amp; Account</span>
                </span>
                <button
                  type="button"
                  onClick={closeMenu}
                  className="p-0.5 text-ink-secondary hover:text-ink rounded-btn cursor-pointer"
                  title="Close menu"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {renderMenuBody()}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Options Modal / Bottom Sheet: Portaled directly to document.body */}
      {isMenuOpen &&
        isMobile &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-end justify-center animate-in fade-in duration-150"
            onClick={closeMenu}
          >
            <div
              className="w-full max-w-lg max-h-[85vh] overflow-y-auto border-t-2 border-accent shadow-2xl p-4 flex flex-col gap-3 animate-in slide-in-from-bottom duration-200 bg-canvas text-ink font-ui rounded-box"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-canvas-border pb-2">
                <span className="font-bold text-sm text-ink flex items-center gap-1.5 font-ui">
                  <span className="w-2 h-2 rounded-full bg-accent" /> Settings &amp; Account
                </span>
                <button
                  type="button"
                  onClick={closeMenu}
                  className="p-1 text-ink-secondary hover:text-ink transition-colors cursor-pointer rounded-btn"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderMenuBody()}
            </div>
          </div>,
          document.body
        )}
    </header>
  );
};
