import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Activity, AlertTriangle, Cpu, Keyboard, Menu, MessageSquarePlus, Search, X } from 'lucide-react';
import type {
  ActivityItem,
  ChatSession,
  ModelOptionId,
  ServerCapabilities,
  ToolDefinition,
  UsageSnapshot,
  UserSettings,
  ViewId,
} from './types';
import { DEFAULT_SETTINGS, TOOL_BY_ID, TOOLS, createId } from './lib/tools';
import {
  formatShortcutKeys,
  getShortcutForView,
  isMacPlatform,
  type ShortcutAction,
} from './lib/shortcuts';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { fetchCapabilities, fetchUsage } from './lib/api';
import { ToolIcon } from './components/ToolIcon';
import { CommandPalette } from './components/CommandPalette';
import { ShortcutsModal } from './components/ShortcutsModal';
import { DashboardView } from './components/views/DashboardView';
import { ChatView } from './components/views/ChatView';
import { WriterView } from './components/views/WriterView';
import { StudyView } from './components/views/StudyView';
import { PromptGeneratorView } from './components/views/PromptGeneratorView';
import { TranslatorView } from './components/views/TranslatorView';
import { CodingView } from './components/views/CodingView';
import { DocumentView } from './components/views/DocumentView';
import { ImageStudioView } from './components/views/ImageStudioView';
import { GameView } from './components/views/GameView';
import { SettingsView } from './components/views/SettingsView';
import { AgentModeView } from './components/views/AgentModeView';

const STORAGE_KEYS = {
  settings: 'prompt1_settings_v1',
  activity: 'prompt1_activity_v1',
  chats: 'prompt1_chats_v1',
};

function createFreshSession(): ChatSession {
  return {
    id: createId(),
    title: 'New conversation',
    messages: [],
    updatedAt: Date.now(),
  };
}

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getViewLabel(view: ViewId): string {
  if (view === 'dashboard') return 'Dashboard';
  if (view === 'settings') return 'Settings';
  return TOOL_BY_ID[view].name;
}

export default function App() {
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutToast, setShortcutToast] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<ServerCapabilities | null>(null);
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);

  const isMac = useMemo(() => isMacPlatform(), []);
  const toastTimerRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<UserSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadFromStorage<Partial<UserSettings>>(STORAGE_KEYS.settings, {}),
  }));

  const [activity, setActivity] = useState<ActivityItem[]>(() =>
    loadFromStorage<ActivityItem[]>(STORAGE_KEYS.activity, [])
  );

  // Only hydrate saved chats from browser localStorage when local persistence is enabled
  const [chatSessions, setChatSessions] = useState<ChatSession[]>(() => {
    const storedSettings = {
      ...DEFAULT_SETTINGS,
      ...loadFromStorage<Partial<UserSettings>>(STORAGE_KEYS.settings, {}),
    };
    if (!storedSettings.persistChatsLocally) {
      return [createFreshSession()];
    }
    const saved = loadFromStorage<ChatSession[]>(STORAGE_KEYS.chats, []);
    return saved.length > 0 ? saved : [createFreshSession()];
  });

  const [activeChatId, setActiveChatId] = useState<string>(() => chatSessions[0]?.id ?? '');
  const [prefillChatPrompt, setPrefillChatPrompt] = useState<string | null>(null);

  const refreshUsage = useCallback(() => {
    fetchUsage()
      .then((data) => setUsage(data))
      .catch(() => {
        // Ignore transient usage refresh errors
      });
  }, []);

  useEffect(() => {
    let active = true;
    fetchCapabilities()
      .then((data) => {
        if (active) setCapabilities(data);
      })
      .catch(() => {
        if (active) {
          setCapabilities({
            textAvailable: false,
            textModel: 'gemini-4-hydrogen',
            availableModels: [
              {
                id: 'auto',
                name: 'Auto (Recommended)',
                description: 'Automatic fallback between available free-tier models.',
                tier: 'free',
              },
            ],
            imageGenerationAvailable: false,
            imageModel: null,
            imageUnavailableReason: 'Unable to reach Prompt1.0 server.',
            storage: {
              cloudConfigured: false,
              mode: 'browser-local',
              note: 'No cloud database is configured. Chat history is stored only in your browser when enabled.',
            },
          });
        }
      });

    fetchUsage()
      .then((data) => {
        if (active) setUsage(data);
      })
      .catch(() => {
        // ignore
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.activity, JSON.stringify(activity));
    } catch {
      // ignore storage errors
    }
  }, [activity]);

  // Respect persistChatsLocally: remove stored chats if disabled
  useEffect(() => {
    try {
      if (settings.persistChatsLocally) {
        localStorage.setItem(STORAGE_KEYS.chats, JSON.stringify(chatSessions.slice(0, 20)));
      } else {
        localStorage.removeItem(STORAGE_KEYS.chats);
      }
    } catch {
      // ignore storage errors
    }
  }, [chatSessions, settings.persistChatsLocally]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const logActivity = useCallback(
    (toolId: ToolDefinition['id'], action: string, preview: string) => {
      const tool = TOOL_BY_ID[toolId];
      const item: ActivityItem = {
        id: createId(),
        toolId,
        toolName: tool.name,
        action,
        preview: preview.slice(0, 120),
        timestamp: Date.now(),
      };
      setActivity((prev) => [item, ...prev].slice(0, 25));
    },
    []
  );

  const showShortcutFeedback = useCallback((message: string) => {
    setShortcutToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setShortcutToast(null);
      toastTimerRef.current = null;
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleNavigate = useCallback((view: ViewId) => {
    setActiveView(view);
    setMobileMenuOpen(false);
  }, []);

  const handleCreateChatSession = useCallback(() => {
    const fresh = createFreshSession();
    setChatSessions((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    setActiveView('chat');
    setMobileMenuOpen(false);
  }, []);

  const handleGlobalShortcut = useCallback(
    (action: ShortcutAction, label: string) => {
      switch (action.type) {
        case 'open-palette':
          setShortcutsOpen(false);
          setMobileMenuOpen(false);
          setPaletteOpen((prev) => !prev);
          break;
        case 'toggle-help':
          setPaletteOpen(false);
          setMobileMenuOpen(false);
          setShortcutsOpen((prev) => !prev);
          break;
        case 'new-chat':
          setPaletteOpen(false);
          setShortcutsOpen(false);
          handleCreateChatSession();
          showShortcutFeedback('New AI Chat started');
          break;
        case 'navigate':
          setPaletteOpen(false);
          setShortcutsOpen(false);
          handleNavigate(action.view);
          showShortcutFeedback(`Switched to ${label}`);
          break;
      }
    },
    [handleCreateChatSession, handleNavigate, showShortcutFeedback]
  );

  useGlobalShortcuts({
    enabled: settings.enableGlobalShortcuts,
    isGameActive: activeView === 'game',
    onAction: handleGlobalShortcut,
  });

  const handleDeleteChatSession = (id: string) => {
    setChatSessions((prev) => {
      const next = prev.filter((s) => s.id !== id);
      if (next.length === 0) {
        const fresh = createFreshSession();
        setActiveChatId(fresh.id);
        return [fresh];
      }
      if (id === activeChatId) {
        setActiveChatId(next[0].id);
      }
      return next;
    });
  };

  const handleUpdateChatSession = (
    id: string,
    updater: (session: ChatSession) => ChatSession
  ) => {
    setChatSessions((prev) => prev.map((s) => (s.id === id ? updater(s) : s)));
  };

  const handleRenameChatSession = (id: string, nextTitle: string) => {
    const cleaned = nextTitle.trim().slice(0, 80);
    if (!cleaned) return;
    setChatSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: cleaned, updatedAt: Date.now() } : s))
    );
  };

  const handleClearChatSessionMessages = (id: string) => {
    setChatSessions((prev) =>
      prev.map((s) =>
        s.id === id
          ? { ...s, messages: [], title: 'New conversation', updatedAt: Date.now() }
          : s
      )
    );
  };

  const handleSendPromptToChat = (promptText: string) => {
    const fresh = createFreshSession();
    setChatSessions((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    setPrefillChatPrompt(promptText);
    setActiveView('chat');
  };

  const handleClearChats = () => {
    const fresh = createFreshSession();
    setChatSessions([fresh]);
    setActiveChatId(fresh.id);
    try {
      localStorage.removeItem(STORAGE_KEYS.chats);
    } catch {
      // ignore
    }
  };

  const sidebarModels = capabilities?.availableModels ?? [
    { id: 'auto' as ModelOptionId, name: 'Auto (Recommended)' },
    { id: 'gemini-4-hydrogen' as ModelOptionId, name: 'Gemini 4 Hydrogen' },
    { id: 'gemini-3.1-flash-lite' as ModelOptionId, name: 'Gemini 3.1 Flash-Lite' },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0A101F]">
      {/* Brand Lockup */}
      <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
        <button
          type="button"
          onClick={() => handleNavigate('dashboard')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-md"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-600 font-display text-sm font-bold text-white">
            P
          </span>
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Prompt1.0
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Quick Tool Search Trigger + Active Model Switcher */}
      <div className="space-y-2 px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setPaletteOpen(true);
          }}
          className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#070B14] px-3 py-1.5 text-xs text-slate-400 transition-colors hover:border-violet-500/40 hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="truncate">Quick search...</span>
          </span>
          <kbd className="rounded border border-slate-800 bg-[#0D1426] px-1.5 py-0.5 font-mono text-[10px] text-slate-400 shrink-0">
            {isMac ? '⌘K' : 'Ctrl+K'}
          </kbd>
        </button>

        <div className="flex items-center gap-2 rounded-lg border border-slate-800/90 bg-[#070B14] px-2.5 py-1.5">
          <Cpu className="h-3.5 w-3.5 shrink-0 text-violet-400" />
          <label htmlFor="sidebar-model-select" className="sr-only">
            Active Gemini Model
          </label>
          <select
            id="sidebar-model-select"
            value={settings.selectedModel}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                selectedModel: e.target.value as ModelOptionId,
              }))
            }
            className="min-h-[28px] w-full min-w-0 bg-transparent text-xs font-medium text-slate-200 focus:outline-none"
          >
            {sidebarModels.map((m) => (
              <option key={m.id} value={m.id} className="bg-[#0A101F] text-slate-100">
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Navigation List */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        <div>
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className={`group flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              activeView === 'dashboard'
                ? 'bg-violet-600/15 text-white border border-violet-500/30'
                : 'text-slate-300 border border-transparent hover:bg-slate-800/50 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <ToolIcon
                id="dashboard"
                className={`h-4 w-4 shrink-0 ${
                  activeView === 'dashboard' ? 'text-violet-300' : 'text-slate-400'
                }`}
              />
              <span>Dashboard</span>
            </span>
            <span className="hidden font-mono text-[10px] text-slate-600 group-hover:text-slate-400 lg:inline">
              {isMac ? '⌥0' : 'Alt+0'}
            </span>
          </button>
        </div>

        <div>
          <p className="px-3 pb-1.5 text-xs font-medium text-slate-500">AI Tools</p>
          <div className="space-y-0.5">
            {TOOLS.map((tool) => {
              const isActive = activeView === tool.id;
              const sc = getShortcutForView(tool.id);
              const hint = sc ? formatShortcutKeys(sc, isMac).join(isMac ? '' : '+') : null;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => handleNavigate(tool.id)}
                  className={`group flex min-h-[42px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-violet-600/15 text-white border border-violet-500/30'
                      : 'text-slate-300 border border-transparent hover:bg-slate-800/50 hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <ToolIcon
                      id={tool.id}
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-violet-300' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{tool.name}</span>
                  </span>
                  {hint && (
                    <span className="hidden shrink-0 font-mono text-[10px] text-slate-600 group-hover:text-slate-400 lg:inline">
                      {hint}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Session Usage Indicator & Bottom Utility Links */}
      <div className="space-y-1 border-t border-slate-800/80 p-3">
        <button
          type="button"
          onClick={() => handleNavigate('settings')}
          className={`flex min-h-[42px] w-full flex-col gap-1 rounded-lg border px-3 py-2 text-left transition-colors ${
            usage?.warningLevel === 'limit'
              ? 'border-rose-500/40 bg-rose-950/30 text-rose-200 hover:border-rose-400/60'
              : usage?.warningLevel === 'approaching'
                ? 'border-amber-500/40 bg-amber-950/25 text-amber-200 hover:border-amber-400/60'
                : 'border-slate-800/90 bg-[#070B14] text-slate-300 hover:border-slate-700 hover:text-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium">
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Activity
                className={`h-3.5 w-3.5 shrink-0 ${
                  usage?.warningLevel === 'limit'
                    ? 'text-rose-400'
                    : usage?.warningLevel === 'approaching'
                      ? 'text-amber-400'
                      : 'text-violet-400'
                }`}
              />
              <span>Session Usage</span>
            </span>
            <span className="font-mono text-[11px] tabular-nums">
              {usage ? `${usage.totalRequests} req` : '0 req'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-400 tabular-nums">
            <span>
              {usage ? `${usage.requestsLastMinute}/${usage.minuteLimit} min` : '0/20 min'}
            </span>
            <span>
              {usage ? `${usage.requestsLastHour}/${usage.hourLimit} hr` : '0/150 hr'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setShortcutsOpen(true);
          }}
          className="group flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800/50 hover:text-white whitespace-nowrap"
        >
          <span className="flex items-center gap-3">
            <Keyboard className="h-4 w-4 shrink-0 text-slate-400" />
            <span>Shortcuts</span>
          </span>
          <span className="hidden font-mono text-[10px] text-slate-600 group-hover:text-slate-400 lg:inline">
            {isMac ? '⌘/' : 'Ctrl+/'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleNavigate('settings')}
          className={`group flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
            activeView === 'settings'
              ? 'bg-violet-600/15 text-white border border-violet-500/30'
              : 'text-slate-300 border border-transparent hover:bg-slate-800/50 hover:text-white'
          }`}
        >
          <span className="flex items-center gap-3">
            <ToolIcon
              id="settings"
              className={`h-4 w-4 shrink-0 ${
                activeView === 'settings' ? 'text-violet-300' : 'text-slate-400'
              }`}
            />
            <span>Settings</span>
          </span>
          <span className="hidden font-mono text-[10px] text-slate-600 group-hover:text-slate-400 lg:inline">
            {isMac ? '⌥,' : 'Alt+,'}
          </span>
        </button>
      </div>
    </div>
  );

  const globalOverlays = (
    <>
      <CommandPalette
        open={paletteOpen}
        isMac={isMac}
        activeView={activeView}
        recentActivity={activity}
        onClose={() => setPaletteOpen(false)}
        onNavigate={handleNavigate}
        onNewChat={handleCreateChatSession}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <ShortcutsModal
        open={shortcutsOpen}
        isMac={isMac}
        shortcutsEnabled={settings.enableGlobalShortcuts}
        onClose={() => setShortcutsOpen(false)}
      />

      <AnimatePresence>
        {shortcutToast && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.14 }}
            className="pointer-events-none fixed bottom-5 right-5 z-50 rounded-lg border border-violet-500/35 bg-[#0D1529] px-3.5 py-2 text-xs font-medium text-slate-100 shadow-xl"
          >
            {shortcutToast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );

  if (activeView === 'game') {
    return (
      <>
        <GameView
          onExit={() => handleNavigate('dashboard')}
          onLogActivity={(action, preview) => logActivity('game', action, preview)}
        />
        {globalOverlays}
      </>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#070B14] text-slate-100">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/80 lg:fixed lg:inset-y-0 lg:left-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: -272 }}
              animate={{ x: 0 }}
              exit={{ x: -272 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 w-72 max-w-[84vw] border-r border-slate-800 shadow-2xl"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-800/80 bg-[#0A101F]/90 px-4 backdrop-blur-md sm:px-6 lg:h-16 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-[#0D1426] text-slate-300 hover:text-white lg:hidden shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="font-display font-semibold text-slate-400 transition-colors hover:text-white whitespace-nowrap shrink-0"
              >
                Prompt1.0
              </button>
              <span className="text-slate-600" aria-hidden="true">
                /
              </span>
              <span className="truncate font-medium text-white">
                {getViewLabel(activeView)}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search tools"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-[#0D1426] text-slate-300 hover:text-white lg:hidden shrink-0"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleCreateChatSession}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap shrink-0"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>New Chat</span>
            </button>
          </div>
        </header>

        {/* Reactive API Usage & Limit Warning Banner */}
        {usage && (usage.warningLevel === 'approaching' || usage.warningLevel === 'limit') && usage.warningMessage && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 text-xs sm:px-6 lg:px-8 ${
              usage.warningLevel === 'limit'
                ? 'border-rose-500/30 bg-rose-950/40 text-rose-100'
                : 'border-amber-500/30 bg-amber-950/35 text-amber-100'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  usage.warningLevel === 'limit' ? 'text-rose-400' : 'text-amber-400'
                }`}
              />
              <p className="leading-snug">{usage.warningMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => handleNavigate('settings')}
              className="font-medium underline underline-offset-2 hover:text-white whitespace-nowrap shrink-0"
            >
              View usage limits
            </button>
          </div>
        )}

        {/* Active Workspace Viewport */}
        <main className="min-w-0 flex-1">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="h-full"
            >
              {activeView === 'dashboard' && (
                <DashboardView
                  settings={settings}
                  capabilities={capabilities}
                  usage={usage}
                  activity={activity}
                  onNavigate={handleNavigate}
                  onClearActivity={() => setActivity([])}
                />
              )}

              {activeView === 'agent' && (
                <AgentModeView
                  settings={settings}
                  onNavigate={handleNavigate}
                  onLogActivity={(action, preview) => logActivity('agent', action, preview)}
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'chat' && (
                <ChatView
                  sessions={chatSessions}
                  activeSessionId={activeChatId}
                  onSelectSession={setActiveChatId}
                  onCreateSession={handleCreateChatSession}
                  onDeleteSession={handleDeleteChatSession}
                  onRenameSession={handleRenameChatSession}
                  onClearSessionMessages={handleClearChatSessionMessages}
                  onUpdateSession={handleUpdateChatSession}
                  settings={settings}
                  prefillPrompt={prefillChatPrompt}
                  onConsumePrefill={() => setPrefillChatPrompt(null)}
                  onLogActivity={(action, preview) => logActivity('chat', action, preview)}
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'writer' && (
                <WriterView
                  settings={settings}
                  onLogActivity={(action, preview) => logActivity('writer', action, preview)}
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'study' && (
                <StudyView
                  settings={settings}
                  onLogActivity={(action, preview) => logActivity('study', action, preview)}
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'prompts' && (
                <PromptGeneratorView
                  settings={settings}
                  onSendToChat={handleSendPromptToChat}
                  onLogActivity={(action, preview) => logActivity('prompts', action, preview)}
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'translator' && (
                <TranslatorView
                  settings={settings}
                  onLogActivity={(action, preview) =>
                    logActivity('translator', action, preview)
                  }
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'coding' && (
                <CodingView
                  settings={settings}
                  onLogActivity={(action, preview) => logActivity('coding', action, preview)}
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'documents' && (
                <DocumentView
                  settings={settings}
                  onLogActivity={(action, preview) =>
                    logActivity('documents', action, preview)
                  }
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'image-studio' && (
                <ImageStudioView
                  capabilities={capabilities}
                  settings={settings}
                  onLogActivity={(action, preview) =>
                    logActivity('image-studio', action, preview)
                  }
                  onUsageChanged={refreshUsage}
                />
              )}

              {activeView === 'settings' && (
                <SettingsView
                  settings={settings}
                  capabilities={capabilities}
                  usage={usage}
                  isMac={isMac}
                  onUpdateSettings={setSettings}
                  onRefreshUsage={refreshUsage}
                  onOpenShortcuts={() => setShortcutsOpen(true)}
                  onClearActivity={() => setActivity([])}
                  onClearChats={handleClearChats}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {globalOverlays}
    </div>
  );
}
