import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActivityItem,
  ServerCapabilities,
  ToolCategory,
  ToolDefinition,
  UsageSnapshot,
  UserSettings,
  ViewId,
} from '../../types';
import { TOOLS, formatRelativeTime } from '../../lib/tools';
import { ToolIcon } from '../ToolIcon';

interface DashboardViewProps {
  settings: UserSettings;
  capabilities: ServerCapabilities | null;
  usage: UsageSnapshot | null;
  activity: ActivityItem[];
  onNavigate: (view: ViewId) => void;
  onClearActivity: () => void;
}

const FILTER_OPTIONS: Array<'All' | ToolCategory> = [
  'All',
  'Core',
  'Language & Code',
  'Media & Docs',
  'Arcade',
];

function getModelDisplayName(
  selectedModel: UserSettings['selectedModel'],
  capabilities: ServerCapabilities | null
): string {
  const match = capabilities?.availableModels?.find((m) => m.id === selectedModel);
  if (match) return match.name;
  if (selectedModel === 'auto') return 'Auto (Smart Fallback)';
  return selectedModel;
}

export function DashboardView({
  settings,
  capabilities,
  usage,
  activity,
  onNavigate,
  onClearActivity,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ToolCategory>('All');

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOLS.filter((tool) => {
      if (categoryFilter !== 'All' && tool.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.summary.toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q) ||
        tool.capabilities.some((c) => c.toLowerCase().includes(q)) ||
        tool.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, categoryFilter]);

  const getToolAvailabilityLabel = (tool: ToolDefinition): string => {
    if (tool.id === 'game') {
      return '60fps Arena · Ready';
    }
    if (tool.id === 'image-studio') {
      return capabilities?.imageGenerationAvailable
        ? 'Create & Edit Ready'
        : 'Prompt & Edit Refiner';
    }
    return capabilities?.textAvailable === false ? 'Key Needed' : 'Ready';
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Workspace Hero Header */}
      <section className="flex flex-col gap-5 border-b border-slate-800/80 pb-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-violet-300">
            Prompt1.0 Unified Workspace & Personal AI Agent
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl [text-wrap:balance]">
            Welcome back, {settings.displayName || 'Creator'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400 sm:text-[15px]">
            Orchestrate multi-step workflows with Prompt1.0 Agent Mode or jump directly into specialized tools—AI Chat, Writer, Study Assistant, Prompt Generator, Translator, Coding Assistant, Document Q&A, Image Studio, and Nebula Pulse.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('agent')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap shrink-0"
          >
            <span>Launch Agent Mode</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-800 bg-[#0F172A] px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-slate-700 hover:bg-slate-800/80 hover:text-white whitespace-nowrap shrink-0"
          >
            <span>Open AI Chat</span>
          </button>
        </div>
      </section>

      {/* Workspace Summary Strip */}
      <section
        aria-label="Workspace overview"
        className="mt-6 grid gap-3 sm:grid-cols-3"
      >
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0D1426] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Active Model</span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap shrink-0"
            >
              Configure
            </button>
          </div>
          <p className="mt-2 truncate font-display text-sm font-semibold text-white">
            {getModelDisplayName(settings.selectedModel, capabilities)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {capabilities?.textAvailable === false
              ? 'Server API key not detected'
              : 'Server-proxied Gemini API'}
          </p>
        </div>

        <div
          className={`flex flex-col justify-between rounded-xl border p-4 ${
            usage?.warningLevel === 'limit'
              ? 'border-rose-500/40 bg-rose-950/20'
              : usage?.warningLevel === 'approaching'
                ? 'border-amber-500/40 bg-amber-950/15'
                : 'border-slate-800/90 bg-[#0D1426]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Session Usage</span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap shrink-0"
            >
              Details
            </button>
          </div>
          <p className="mt-2 font-mono text-lg font-semibold text-white tabular-nums">
            {usage ? usage.totalRequests : 0}{' '}
            <span className="font-sans text-xs font-normal text-slate-400">requests</span>
          </p>
          <p
            className={`mt-1 text-xs ${
              usage?.warningLevel === 'limit'
                ? 'text-rose-300'
                : usage?.warningLevel === 'approaching'
                  ? 'text-amber-300'
                  : 'font-mono text-slate-500 tabular-nums'
            }`}
          >
            {usage?.warningMessage
              ? usage.warningMessage
              : usage
                ? `${usage.requestsLastMinute}/${usage.minuteLimit} min · ${usage.requestsLastHour}/${usage.hourLimit} hr · Free-tier quota`
                : 'Loading rate limits...'}
          </p>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0D1426] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-400">Chat History</span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap shrink-0"
            >
              Manage
            </button>
          </div>
          <p className="mt-2 font-display text-sm font-semibold text-white">
            {settings.persistChatsLocally ? 'Saved on this browser' : 'Session-only memory'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {capabilities?.storage?.cloudConfigured
              ? 'Cloud sync connected'
              : 'Cloud database sync not configured'}
          </p>
        </div>
      </section>

      {/* Search & Category Controls */}
      <section className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search AI tools (e.g., email, quiz, PDF, debug)..."
            aria-label="Search AI tools"
            className="min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#0D1426] pl-10 pr-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-800/90 bg-[#0B1222] p-1">
          {FILTER_OPTIONS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {/* Tools Grid */}
      <section className="mt-6" aria-label="AI Tools">
        <div className="mb-3.5 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">
            AI Tools
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {filteredTools.length} of {TOOLS.length} shown
          </span>
        </div>

        {filteredTools.length === 0 ? (
          <div className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-10 text-center">
            <p className="text-sm font-medium text-slate-200">No matching tools found</p>
            <p className="mt-1 text-xs text-slate-400">
              Try a broader term or reset the category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('All');
              }}
              className="mt-4 inline-flex min-h-[40px] items-center rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {filteredTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigate(tool.id)}
                className="group flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 text-left transition-colors hover:border-violet-500/45 hover:bg-[#111A30] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#080D1A] text-violet-300 transition-colors group-hover:border-violet-500/40 group-hover:text-violet-200">
                      <ToolIcon id={tool.id} className="h-4 w-4" />
                    </div>
                    <ArrowRight className="h-4 w-4 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-violet-300" />
                  </div>

                  <h3 className="mt-4 font-display text-base font-semibold text-white">
                    {tool.name}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    {tool.summary}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-1.5 border-t border-slate-800/70 pt-3 text-[11px] text-slate-500">
                  <span>{tool.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate text-slate-400">
                    {getToolAvailabilityLabel(tool)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Recent Activity */}
      <section className="mt-10" aria-label="Recent Activity">
        <div className="mb-3.5 flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-white">
            Recent Activity
          </h2>
          {activity.length > 0 && (
            <button
              type="button"
              onClick={onClearActivity}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-rose-300 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear history</span>
            </button>
          )}
        </div>

        {activity.length === 0 ? (
          <div className="flex flex-col items-center justify-between gap-4 rounded-xl border border-slate-800/90 bg-[#0D1426] p-6 sm:flex-row">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              <div>
                <p className="text-sm font-medium text-slate-200">No recent activity yet</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Your recent chats, drafts, study notes, translations, and prompts will appear here automatically.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/70 px-3.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <span>Try AI Chat</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-800/90 bg-[#0D1426]">
            <ul className="divide-y divide-slate-800/80">
              {activity.slice(0, 8).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.toolId)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 px-4 py-3.5 text-left transition-colors hover:bg-slate-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-[#080D1A] text-violet-300">
                        <ToolIcon id={item.toolId} className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span className="font-medium text-slate-200">{item.toolName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.action}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {item.preview}
                        </p>
                      </div>
                    </div>

                    <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums">
                      {formatRelativeTime(item.timestamp)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
