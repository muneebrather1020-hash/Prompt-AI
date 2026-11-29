import type { ViewId } from '../types';

export type ShortcutAction =
  | { type: 'open-palette' }
  | { type: 'new-chat' }
  | { type: 'toggle-help' }
  | { type: 'navigate'; view: ViewId };

export interface ShortcutDefinition {
  id: string;
  label: string;
  description: string;
  group: 'Actions' | 'Tool Switching';
  code: string;
  mod?: boolean; // Cmd on macOS, Ctrl on Windows/Linux
  shift?: boolean;
  alt?: boolean;
  allowInInput?: boolean;
  action: ShortcutAction;
  /** Human-readable key tokens (Mac vs PC) */
  macKeys: string[];
  pcKeys: string[];
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
      ?.platform ||
    navigator.platform ||
    navigator.userAgent ||
    '';
  return /mac|iphone|ipad|ipod/i.test(platform);
}

export function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export const GLOBAL_SHORTCUTS: ShortcutDefinition[] = [
  {
    id: 'open-palette',
    label: 'Quick Tool Search',
    description: 'Open command palette to search and switch AI tools',
    group: 'Actions',
    code: 'KeyK',
    mod: true,
    allowInInput: true,
    action: { type: 'open-palette' },
    macKeys: ['⌘', 'K'],
    pcKeys: ['Ctrl', 'K'],
  },
  {
    id: 'new-chat',
    label: 'New AI Chat',
    description: 'Start a fresh AI Chat conversation immediately',
    group: 'Actions',
    code: 'KeyC',
    mod: true,
    shift: true,
    allowInInput: true,
    action: { type: 'new-chat' },
    macKeys: ['⌘', '⇧', 'C'],
    pcKeys: ['Ctrl', 'Shift', 'C'],
  },
  {
    id: 'toggle-help',
    label: 'Keyboard Shortcuts',
    description: 'Show or hide the keyboard shortcut reference',
    group: 'Actions',
    code: 'Slash',
    mod: true,
    allowInInput: true,
    action: { type: 'toggle-help' },
    macKeys: ['⌘', '/'],
    pcKeys: ['Ctrl', '/'],
  },
  {
    id: 'nav-dashboard',
    label: 'Dashboard',
    description: 'Jump to the main Prompt1.0 dashboard',
    group: 'Tool Switching',
    code: 'Digit0',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'dashboard' },
    macKeys: ['⌥', '0'],
    pcKeys: ['Alt', '0'],
  },
  {
    id: 'nav-agent',
    label: 'Agent Mode',
    description: 'Open Prompt1.0 Personal AI Agent Mode',
    group: 'Tool Switching',
    code: 'KeyA',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'agent' },
    macKeys: ['⌥', 'A'],
    pcKeys: ['Alt', 'A'],
  },
  {
    id: 'nav-chat',
    label: 'AI Chat',
    description: 'Switch to AI Chat',
    group: 'Tool Switching',
    code: 'Digit1',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'chat' },
    macKeys: ['⌥', '1'],
    pcKeys: ['Alt', '1'],
  },
  {
    id: 'nav-writer',
    label: 'AI Writer',
    description: 'Switch to AI Writer',
    group: 'Tool Switching',
    code: 'Digit2',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'writer' },
    macKeys: ['⌥', '2'],
    pcKeys: ['Alt', '2'],
  },
  {
    id: 'nav-study',
    label: 'Study Assistant',
    description: 'Switch to Study Assistant',
    group: 'Tool Switching',
    code: 'Digit3',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'study' },
    macKeys: ['⌥', '3'],
    pcKeys: ['Alt', '3'],
  },
  {
    id: 'nav-prompts',
    label: 'Prompt Generator',
    description: 'Switch to Prompt Generator',
    group: 'Tool Switching',
    code: 'Digit4',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'prompts' },
    macKeys: ['⌥', '4'],
    pcKeys: ['Alt', '4'],
  },
  {
    id: 'nav-translator',
    label: 'AI Translator',
    description: 'Switch to AI Translator',
    group: 'Tool Switching',
    code: 'Digit5',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'translator' },
    macKeys: ['⌥', '5'],
    pcKeys: ['Alt', '5'],
  },
  {
    id: 'nav-coding',
    label: 'AI Coding Assistant',
    description: 'Switch to AI Coding Assistant',
    group: 'Tool Switching',
    code: 'Digit6',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'coding' },
    macKeys: ['⌥', '6'],
    pcKeys: ['Alt', '6'],
  },
  {
    id: 'nav-documents',
    label: 'Document Assistant',
    description: 'Switch to Document Assistant',
    group: 'Tool Switching',
    code: 'Digit7',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'documents' },
    macKeys: ['⌥', '7'],
    pcKeys: ['Alt', '7'],
  },
  {
    id: 'nav-image-studio',
    label: 'AI Image Studio',
    description: 'Switch to AI Image Studio',
    group: 'Tool Switching',
    code: 'Digit8',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'image-studio' },
    macKeys: ['⌥', '8'],
    pcKeys: ['Alt', '8'],
  },
  {
    id: 'nav-game',
    label: 'Nebula Pulse',
    description: 'Launch Nebula Pulse 2D arcade game',
    group: 'Tool Switching',
    code: 'Digit9',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'game' },
    macKeys: ['⌥', '9'],
    pcKeys: ['Alt', '9'],
  },
  {
    id: 'nav-settings',
    label: 'Settings',
    description: 'Open workspace settings',
    group: 'Tool Switching',
    code: 'Comma',
    alt: true,
    allowInInput: true,
    action: { type: 'navigate', view: 'settings' },
    macKeys: ['⌥', ','],
    pcKeys: ['Alt', ','],
  },
];

export function getShortcutForView(view: ViewId): ShortcutDefinition | undefined {
  return GLOBAL_SHORTCUTS.find(
    (s) => s.action.type === 'navigate' && s.action.view === view
  );
}

export function formatShortcutKeys(def: ShortcutDefinition, isMac: boolean): string[] {
  return isMac ? def.macKeys : def.pcKeys;
}

export function matchesShortcut(e: KeyboardEvent, def: ShortcutDefinition): boolean {
  if (e.code !== def.code) return false;

  const hasMod = e.metaKey || e.ctrlKey;
  if (Boolean(def.mod) !== hasMod) return false;
  if (Boolean(def.shift) !== e.shiftKey) return false;
  if (Boolean(def.alt) !== e.altKey) return false;

  return true;
}
