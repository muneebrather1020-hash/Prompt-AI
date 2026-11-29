import type { AgentMemoryItem } from '../types';
import { createId } from './tools';

// Dedicated browser storage key, kept strictly separate from conversation history
export const AGENT_MEMORY_STORAGE_KEY = 'prompt1_agent_memories_v1';

const FORBIDDEN_SECRET_PATTERNS =
  /\b(password|passcode|passphrase|secret\s*key|api\s*key|private\s*key|access\s*token|bearer\s+token|ssn|social\s+security|credit\s+card|cvv)\b|AIza[0-9A-Za-z\-_]{10,}|sk-[0-9A-Za-z]{15,}/i;

export function validateMemorySafety(
  key: string,
  value: string
): { valid: true } | { valid: false; reason: string } {
  const cleanKey = key.trim();
  const cleanVal = value.trim();

  if (!cleanKey || !cleanVal) {
    return { valid: false, reason: 'Both a memory label and value are required.' };
  }
  if (cleanKey.length > 80) {
    return { valid: false, reason: 'Memory label must be 80 characters or fewer.' };
  }
  if (cleanVal.length > 300) {
    return { valid: false, reason: 'Memory value must be 300 characters or fewer.' };
  }
  if (FORBIDDEN_SECRET_PATTERNS.test(cleanKey) || FORBIDDEN_SECRET_PATTERNS.test(cleanVal)) {
    return {
      valid: false,
      reason:
        'Security Guard: Passwords, API keys, tokens, and payment credentials cannot be stored in Agent Memory.',
    };
  }
  return { valid: true };
}

export function loadAgentMemories(): AgentMemoryItem[] {
  try {
    const raw = localStorage.getItem(AGENT_MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is AgentMemoryItem =>
        Boolean(m) &&
        typeof m.id === 'string' &&
        typeof m.key === 'string' &&
        typeof m.value === 'string' &&
        validateMemorySafety(m.key, m.value).valid
    );
  } catch {
    return [];
  }
}

export function saveAgentMemories(memories: AgentMemoryItem[]): void {
  try {
    const safeList = memories.filter((m) => validateMemorySafety(m.key, m.value).valid).slice(0, 50);
    localStorage.setItem(AGENT_MEMORY_STORAGE_KEY, JSON.stringify(safeList));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function createMemoryItem(params: {
  category: AgentMemoryItem['category'];
  key: string;
  value: string;
}): AgentMemoryItem {
  const now = Date.now();
  return {
    id: createId(),
    category: params.category,
    key: params.key.trim().slice(0, 80),
    value: params.value.trim().slice(0, 300),
    createdAt: now,
    updatedAt: now,
  };
}
