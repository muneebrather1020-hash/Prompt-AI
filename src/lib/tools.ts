import type { ToolDefinition, UserSettings } from '../types';

export const TOOLS: ToolDefinition[] = [
  {
    id: 'agent',
    name: 'Agent Mode',
    shortName: 'Agent Mode',
    category: 'Core',
    summary: 'Personal AI Agent that plans multi-step workflows, invokes internal tools with Gemini function calling, and remembers approved preferences.',
    capabilities: ['Multi-step planner', '7-tool orchestration', 'Personal memory'],
    keywords: ['agent', 'plan', 'autonomous', 'workflow', 'task', 'memory', 'orchestrate', 'automate'],
    priority: true,
  },
  {
    id: 'chat',
    name: 'AI Chat',
    shortName: 'AI Chat',
    category: 'Core',
    summary: 'Real-time multi-turn conversations with session history, Markdown formatting, and instant copy.',
    capabilities: ['Streaming Q&A', 'Session history', 'Markdown & code'],
    keywords: ['chat', 'assistant', 'conversation', 'ask', 'questions', 'gemini'],
    priority: true,
  },
  {
    id: 'writer',
    name: 'AI Writer',
    shortName: 'AI Writer',
    category: 'Core',
    summary: 'Draft articles, compose emails, rewrite paragraphs for clarity, or summarize long text.',
    capabilities: ['Articles', 'Emails', 'Rewriter', 'Summarizer'],
    keywords: ['write', 'article', 'blog', 'email', 'rewrite', 'summarize', 'copy'],
    priority: true,
  },
  {
    id: 'study',
    name: 'Study Assistant',
    shortName: 'Study',
    category: 'Core',
    summary: 'Break down complex topics, generate exam-ready notes, answer questions, and practice with quizzes.',
    capabilities: ['Explanations', 'Study notes', 'Academic Q&A', 'Practice quizzes'],
    keywords: ['study', 'learn', 'education', 'notes', 'quiz', 'practice', 'exam', 'homework'],
    priority: true,
  },
  {
    id: 'prompts',
    name: 'Prompt Generator',
    shortName: 'Prompts',
    category: 'Core',
    summary: 'Turn rough goals into structured, reusable AI prompts across writing, education, coding, and creativity.',
    capabilities: ['Writing', 'Education', 'Coding', 'Creativity'],
    keywords: ['prompt', 'engineering', 'template', 'ideas', 'creative', 'workflow'],
    priority: true,
  },
  {
    id: 'translator',
    name: 'AI Translator',
    shortName: 'Translator',
    category: 'Language & Code',
    summary: 'Translate text across major world languages with tone control, pronunciation, and nuance notes.',
    capabilities: ['Auto-detect', 'Tone control', 'Nuance notes'],
    keywords: ['translate', 'language', 'spanish', 'french', 'arabic', 'japanese', 'multilingual'],
  },
  {
    id: 'coding',
    name: 'AI Coding Assistant',
    shortName: 'Coding',
    category: 'Language & Code',
    summary: 'Explain unfamiliar code, diagnose error messages, and generate beginner-friendly examples.',
    capabilities: ['Explain code', 'Debug errors', 'Examples'],
    keywords: ['code', 'programming', 'debug', 'error', 'python', 'javascript', 'typescript'],
  },
  {
    id: 'documents',
    name: 'Document Assistant',
    shortName: 'Documents',
    category: 'Media & Docs',
    summary: 'Upload PDFs, text files, notes, or document images and ask grounded questions about their contents.',
    capabilities: ['PDF & text upload', 'Grounded Q&A', 'Key extraction'],
    keywords: ['document', 'pdf', 'file', 'upload', 'analyze', 'read', 'summary'],
  },
  {
    id: 'image-studio',
    name: 'AI Image Studio',
    shortName: 'Image Studio',
    category: 'Media & Docs',
    summary: 'Create & edit visual prompt studio with reference image analysis and model-gated rendering.',
    capabilities: ['Create & Edit', 'Reference analysis', 'Model-gated render'],
    keywords: ['image', 'art', 'studio', 'picture', 'visual', 'generate', 'edit', 'illustration'],
  },
  {
    id: 'game',
    name: 'Nebula Pulse',
    shortName: 'Nebula Pulse',
    category: 'Arcade',
    summary: '60fps 2D orbital arena game—collect cores, dash-shatter drones, and dodge telegraphed beams.',
    capabilities: ['60fps Canvas', 'Dash parry', 'Web Audio synth'],
    keywords: ['game', 'arcade', 'play', 'nebula', 'pulse', '2d', 'fun', 'interactive'],
  },
];

export const TOOL_BY_ID = Object.fromEntries(TOOLS.map((t) => [t.id, t])) as Record<
  ToolDefinition['id'],
  ToolDefinition
>;

export const DEFAULT_SETTINGS: UserSettings = {
  displayName: 'Creator',
  selectedModel: 'auto',
  responseStyle: 'balanced',
  enterToSend: true,
  persistChatsLocally: true,
  enableGlobalShortcuts: true,
  writerDefaultTone: 'Professional',
  writerDefaultLength: 'Medium',
  studyDefaultLevel: 'Undergraduate',
  studyDefaultQuestionCount: 5,
  defaultTargetLanguage: 'Spanish',
  translatorDefaultTone: 'Natural',
  translatorIncludeNotes: true,
  codingDefaultLanguage: 'Auto-detect',
  promptDefaultFormat: 'Structured sections with bullet points',
};

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
