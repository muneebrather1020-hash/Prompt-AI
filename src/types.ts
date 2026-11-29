export type ViewId =
  | 'dashboard'
  | 'chat'
  | 'writer'
  | 'study'
  | 'prompts'
  | 'translator'
  | 'coding'
  | 'documents'
  | 'image-studio'
  | 'game'
  | 'settings';

export type ToolCategory = 'Core' | 'Language & Code' | 'Media & Docs' | 'Arcade';

export type ModelOptionId = 'auto' | 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export interface AvailableModelInfo {
  id: ModelOptionId;
  name: string;
  description: string;
  tier: 'free';
}

export interface ToolDefinition {
  id: Exclude<ViewId, 'dashboard' | 'settings'>;
  name: string;
  shortName: string;
  category: ToolCategory;
  summary: string;
  capabilities: string[];
  keywords: string[];
  priority?: boolean;
}

export interface ActivityItem {
  id: string;
  toolId: Exclude<ViewId, 'dashboard' | 'settings'>;
  toolName: string;
  action: string;
  preview: string;
  timestamp: number;
}

export interface UserSettings {
  displayName: string;
  selectedModel: ModelOptionId;
  responseStyle: 'concise' | 'balanced' | 'detailed';
  enterToSend: boolean;
  persistChatsLocally: boolean;
  enableGlobalShortcuts: boolean;
  // Tool-specific defaults
  writerDefaultTone: string;
  writerDefaultLength: string;
  studyDefaultLevel: string;
  studyDefaultQuestionCount: number;
  defaultTargetLanguage: string;
  translatorDefaultTone: string;
  translatorIncludeNotes: boolean;
  codingDefaultLanguage: string;
  promptDefaultFormat: string;
}

export interface StorageCapability {
  cloudConfigured: boolean;
  mode: 'browser-local';
  note: string;
}

export interface ServerCapabilities {
  textAvailable: boolean;
  textModel: string;
  fallbackTextModel?: string;
  availableModels: AvailableModelInfo[];
  imageGenerationAvailable: boolean;
  imageModel: string | null;
  imageUnavailableReason: string | null;
  storage: StorageCapability;
}

export interface UsageSnapshot {
  totalRequests: number;
  requestsLastMinute: number;
  minuteLimit: number;
  requestsLastHour: number;
  hourLimit: number;
  byTool: Record<string, number>;
  byModel: Record<string, number>;
  lastRequestAt: number | null;
  warningLevel?: 'none' | 'approaching' | 'limit';
  warningMessage?: string | null;
}

export interface ResponseMeta {
  model?: string;
  fallbackUsed?: boolean;
  latencyMs?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: number;
  model?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface PracticeQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: string;
}

export interface GeneratedPromptItem {
  title: string;
  strategy: string;
  prompt: string;
  whyItWorks: string;
  tips: string;
}
