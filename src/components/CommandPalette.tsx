import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Clock,
  CornerDownLeft,
  Keyboard,
  MessageSquarePlus,
  Search,
  X,
} from 'lucide-react';
import type { ActivityItem, ViewId } from '../types';
import { TOOLS, formatRelativeTime } from '../lib/tools';
import {
  GLOBAL_SHORTCUTS,
  formatShortcutKeys,
  getShortcutForView,
} from '../lib/shortcuts';
import { ToolIcon } from './ToolIcon';

interface CommandPaletteProps {
  open: boolean;
  isMac: boolean;
  activeView: ViewId;
  recentActivity: ActivityItem[];
  onClose: () => void;
  onNavigate: (view: ViewId) => void;
  onNewChat: () => void;
  onOpenShortcuts: () => void;
}

interface PaletteEntry {
  id: string;
  group: 'Quick Actions' | 'AI Tools' | 'Workspace' | 'Recent Activity';
  title: string;
  subtitle: string;
  keywords: string;
  icon: 'new-chat' | 'shortcuts' | 'activity' | ViewId;
  shortcutKeys?: string[];
  isActive?: boolean;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  isMac,
  activeView,
  recentActivity,
  onClose,
  onNavigate,
  onNewChat,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const newChatShortcut = GLOBAL_SHORTCUTS.find((s) => s.id === 'new-chat');
  const helpShortcut = GLOBAL_SHORTCUTS.find((s) => s.id === 'toggle-help');
  const dashboardShortcut = getShortcutForView('dashboard');
  const settingsShortcut = getShortcutForView('settings');

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const entries: PaletteEntry[] = [
      {
        id: 'action-new-chat',
        group: 'Quick Actions',
        title: 'New AI Chat',
        subtitle: 'Start a fresh conversation in AI Chat',
        keywords: 'new chat conversation fresh message ask',
        icon: 'new-chat',
        shortcutKeys: newChatShortcut ? formatShortcutKeys(newChatShortcut, isMac) : undefined,
        onSelect: () => {
          onNewChat();
          onClose();
        },
      },
      {
        id: 'action-shortcuts',
        group: 'Quick Actions',
        title: 'View Keyboard Shortcuts',
        subtitle: 'See all navigation and tool switching shortcuts',
        keywords: 'keyboard shortcuts hotkeys keys help guide',
        icon: 'shortcuts',
        shortcutKeys: helpShortcut ? formatShortcutKeys(helpShortcut, isMac) : undefined,
        onSelect: () => {
          onClose();
          onOpenShortcuts();
        },
      },
    ];

    for (const tool of TOOLS) {
      const sc = getShortcutForView(tool.id);
      entries.push({
        id: `tool-${tool.id}`,
        group: 'AI Tools',
        title: tool.name,
        subtitle: `${tool.category} · ${tool.capabilities.join(' / ')}`,
        keywords: `${tool.name} ${tool.summary} ${tool.category} ${tool.keywords.join(' ')} ${tool.capabilities.join(' ')}`,
        icon: tool.id,
        shortcutKeys: sc ? formatShortcutKeys(sc, isMac) : undefined,
        isActive: activeView === tool.id,
        onSelect: () => {
          onNavigate(tool.id);
          onClose();
        },
      });
    }

    entries.push(
      {
        id: 'workspace-dashboard',
        group: 'Workspace',
        title: 'Dashboard',
        subtitle: 'Overview, tool search, and recent activity',
        keywords: 'home dashboard overview tools',
        icon: 'dashboard',
        shortcutKeys: dashboardShortcut ? formatShortcutKeys(dashboardShortcut, isMac) : undefined,
        isActive: activeView === 'dashboard',
        onSelect: () => {
          onNavigate('dashboard');
          onClose();
        },
      },
      {
        id: 'workspace-settings',
        group: 'Workspace',
        title: 'Settings',
        subtitle: 'Workspace preferences, shortcuts, and local data',
        keywords: 'settings preferences config shortcuts theme',
        icon: 'settings',
        shortcutKeys: settingsShortcut ? formatShortcutKeys(settingsShortcut, isMac) : undefined,
        isActive: activeView === 'settings',
        onSelect: () => {
          onNavigate('settings');
          onClose();
        },
      }
    );

    for (const act of recentActivity.slice(0, 4)) {
      entries.push({
        id: `recent-${act.id}`,
        group: 'Recent Activity',
        title: `${act.toolName} · ${act.action}`,
        subtitle: `${act.preview} · ${formatRelativeTime(act.timestamp)}`,
        keywords: `${act.toolName} ${act.action} ${act.preview} recent history`,
        icon: 'activity',
        onSelect: () => {
          onNavigate(act.toolId);
          onClose();
        },
      });
    }

    return entries;
  }, [
    activeView,
    dashboardShortcut,
    helpShortcut,
    isMac,
    newChatShortcut,
    onClose,
    onNavigate,
    onNewChat,
    onOpenShortcuts,
    recentActivity,
    settingsShortcut,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allEntries;
    const terms = q.split(/\s+/);
    return allEntries.filter((entry) => {
      const haystack = `${entry.title} ${entry.subtitle} ${entry.keywords}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }, [allEntries, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-index="${selectedIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, selectedIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = filtered[selectedIndex];
      if (chosen) chosen.onSelect();
    }
  };

  // Group filtered entries preserving order and flat index mapping
  const grouped = useMemo(() => {
    const groups: { name: PaletteEntry['group']; items: { entry: PaletteEntry; flatIdx: number }[] }[] = [];
    filtered.forEach((entry, flatIdx) => {
      let bucket = groups.find((g) => g.name === entry.group);
      if (!bucket) {
        bucket = { name: entry.group, items: [] };
        groups.push(bucket);
      }
      bucket.items.push({ entry, flatIdx });
    });
    return groups;
  }, [filtered]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[10vh] sm:pt-[14vh]"
          role="dialog"
          aria-modal="true"
          aria-label="Quick tool search"
          onKeyDown={handleKeyDown}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#03060E]/75 backdrop-blur-xs"
          />

          {/* Palette Panel */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0B1224] shadow-2xl"
          >
            {/* Search Header */}
            <div className="flex items-center gap-3 border-b border-slate-800/90 px-4 py-3.5">
              <Search className="h-4 w-4 shrink-0 text-violet-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to an AI tool, action, or recent session..."
                aria-label="Search tools and actions"
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none sm:text-[15px]"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md border border-slate-800 bg-[#070B14] px-2 py-0.5 font-mono text-[11px] text-slate-400 hover:text-white"
                >
                  Esc
                </button>
              )}
            </div>

            {/* Results List */}
            <div
              ref={listRef}
              role="listbox"
              className="max-h-[56vh] overflow-y-auto p-2"
            >
              {grouped.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-300">No matching tools or actions</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Try searching for chat, writer, quiz, translator, code, PDF, or game.
                  </p>
                </div>
              ) : (
                grouped.map((group) => (
                  <div key={group.name} className="mb-2 last:mb-0">
                    <p className="px-3 py-1.5 text-[11px] font-medium text-slate-500">
                      {group.name}
                    </p>
                    <div className="space-y-0.5">
                      {group.items.map(({ entry, flatIdx }) => {
                        const isSelected = flatIdx === selectedIndex;
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            data-palette-index={flatIdx}
                            onMouseEnter={() => setSelectedIndex(flatIdx)}
                            onClick={entry.onSelect}
                            className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                              isSelected
                                ? 'bg-violet-600/20 text-white'
                                : 'text-slate-300 hover:bg-slate-800/50'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <div
                                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                                  isSelected
                                    ? 'border-violet-500/50 bg-violet-600/25 text-violet-200'
                                    : 'border-slate-800 bg-[#070C1A] text-slate-400'
                                }`}
                              >
                                {entry.icon === 'new-chat' ? (
                                  <MessageSquarePlus className="h-4 w-4" />
                                ) : entry.icon === 'shortcuts' ? (
                                  <Keyboard className="h-4 w-4" />
                                ) : entry.icon === 'activity' ? (
                                  <Clock className="h-4 w-4" />
                                ) : (
                                  <ToolIcon id={entry.icon} className="h-4 w-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-sm font-medium text-white">
                                    {entry.title}
                                  </span>
                                  {entry.isActive && (
                                    <span className="text-[11px] text-violet-300">· Current</span>
                                  )}
                                </div>
                                <p className="truncate text-xs text-slate-400">
                                  {entry.subtitle}
                                </p>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              {entry.shortcutKeys ? (
                                entry.shortcutKeys.map((key) => (
                                  <kbd
                                    key={key}
                                    className="rounded border border-slate-700/80 bg-[#070B14] px-1.5 py-0.5 font-mono text-[11px] text-slate-300"
                                  >
                                    {key}
                                  </kbd>
                                ))
                              ) : isSelected ? (
                                <CornerDownLeft className="h-3.5 w-3.5 text-violet-300" />
                              ) : null}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Hints */}
            <div className="flex items-center justify-between border-t border-slate-800/90 bg-[#080D1B] px-4 py-2.5 text-[11px] text-slate-500">
              <div className="flex items-center gap-3 font-mono">
                <span>↑↓ Move</span>
                <span>↵ Open</span>
                <span>Esc Close</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShortcuts();
                }}
                className="text-slate-400 transition-colors hover:text-violet-300 whitespace-nowrap"
              >
                All shortcuts ({isMac ? '⌘/' : 'Ctrl+/'})
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
