import { useEffect } from 'react';
import {
  GLOBAL_SHORTCUTS,
  isEditableElement,
  matchesShortcut,
  type ShortcutAction,
} from '../lib/shortcuts';

interface UseGlobalShortcutsOptions {
  enabled: boolean;
  isGameActive: boolean;
  onAction: (action: ShortcutAction, label: string) => void;
}

export function useGlobalShortcuts({
  enabled,
  isGameActive,
  onAction,
}: UseGlobalShortcutsOptions) {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;

      // Support "?" to open Keyboard Shortcuts help when not typing and not playing the game
      if (
        !isGameActive &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key === '?' &&
        !isEditableElement(e.target)
      ) {
        e.preventDefault();
        onAction({ type: 'toggle-help' }, 'Keyboard Shortcuts');
        return;
      }

      for (const def of GLOBAL_SHORTCUTS) {
        // While inside Nebula Pulse, only allow Cmd/Ctrl+K so gameplay keys stay untouched
        if (isGameActive && def.id !== 'open-palette') {
          continue;
        }

        if (!matchesShortcut(e, def)) continue;

        if (!def.allowInInput && isEditableElement(e.target)) {
          continue;
        }

        e.preventDefault();
        e.stopPropagation();
        onAction(def.action, def.label);
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, isGameActive, onAction]);
}
