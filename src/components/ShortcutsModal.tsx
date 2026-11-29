import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { GLOBAL_SHORTCUTS, formatShortcutKeys } from '../lib/shortcuts';

interface ShortcutsModalProps {
  open: boolean;
  isMac: boolean;
  shortcutsEnabled: boolean;
  onClose: () => void;
}

export function ShortcutsModal({
  open,
  isMac,
  shortcutsEnabled,
  onClose,
}: ShortcutsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const actions = GLOBAL_SHORTCUTS.filter((s) => s.group === 'Actions');
  const tools = GLOBAL_SHORTCUTS.filter((s) => s.group === 'Tool Switching');

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#03060E]/75 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 4 }}
            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0B1224] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800/90 px-5 py-4">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  Keyboard Shortcuts
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  {shortcutsEnabled
                    ? 'Global shortcuts are active across Prompt1.0.'
                    : 'Global shortcuts are currently disabled in Settings.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close shortcuts dialog"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div>
                <h3 className="mb-2 text-xs font-medium text-slate-400">Actions</h3>
                <ul className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/90 bg-[#080D1B]">
                  {actions.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-100">{item.label}</p>
                        <p className="text-xs text-slate-400">{item.description}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {formatShortcutKeys(item, isMac).map((key) => (
                          <kbd
                            key={key}
                            className="rounded border border-slate-700 bg-[#0F172A] px-2 py-0.5 font-mono text-xs text-slate-200"
                          >
                            {key}
                          </kbd>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-medium text-slate-400">Quick Tool Switching</h3>
                <ul className="divide-y divide-slate-800/80 rounded-xl border border-slate-800/90 bg-[#080D1B]">
                  {tools.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-4 px-4 py-2 text-sm"
                    >
                      <span className="text-slate-200">{item.label}</span>
                      <div className="flex shrink-0 items-center gap-1">
                        {formatShortcutKeys(item, isMac).map((key) => (
                          <kbd
                            key={key}
                            className="rounded border border-slate-700 bg-[#0F172A] px-2 py-0.5 font-mono text-xs text-slate-200"
                          >
                            {key}
                          </kbd>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
