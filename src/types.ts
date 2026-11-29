export type ViewId =
  | 'dashboard'
  | 'agent'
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

export type AgentToolId =
  | 'ai_chat'
  | 'ai_writer'
  | 'study_assistant'
  | 'ai_translator'
  | 'prompt_generator'
  | 'coding_assistant'
  | 'document_assistant'
  | 'gmail_search_read'
  | 'gmail_create_draft'
  | 'gmail_send_email'
  | 'gmail_organize_email'
  | 'whatsapp_prepare_message'
  | 'android_device_action';

export type AgentStepStatus =
  | 'pending'
  | 'awaiting_approval'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ApprovalMetadata {
  targetApp: 'Gmail' | 'WhatsApp' | 'Android Device' | 'Prompt1.0 Workspace';
  actionType: string;
  recipient: string;
  subject?: string;
  content: string;
}

export interface AgentStep {
  id: string;
  stepNumber: number;
  title: string;
  toolId: AgentToolId;
  toolName: string;
  viewId: Exclude<ViewId, 'dashboard' | 'settings' | 'image-studio' | 'game'>;
  category?: 'internal' | 'gmail' | 'whatsapp' | 'android';
  targetApp?: 'Prompt1.0 Workspace' | 'Gmail' | 'WhatsApp' | 'Android Device';
  rationale: string;
  parameters: Record<string, unknown>;
  requiresApproval: boolean;
  approvalReason?: string;
  approvalDetails?: ApprovalMetadata;
  approved?: boolean;
  status: AgentStepStatus;
  outputMarkdown?: string;
  errorMessage?: string;
  externalAction?: {
    type: 'whatsapp_deeplink' | 'android_intent';
    url: string;
    label: string;
    recipient: string;
  };
  meta?: ResponseMeta;
}

export interface ApprovalRequestItem {
  id: string;
  createdAt: number;
  updatedAt: number;
  stepId: string;
  stepNumber: number;
  toolId: AgentToolId;
  targetApp: 'Gmail' | 'WhatsApp' | 'Android Device' | 'Prompt1.0 Workspace';
  actionType: string;
  recipient: string;
  subject?: string;
  content: string;
  parameters: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'executed' | 'failed';
  executionResult?: string;
  deviceOrigin?: string;
}

export interface MultiDeviceSyncSnapshot {
  version: number;
  updatedAt: number;
  activeTask: {
    taskId: string;
    goal: string;
    goalSummary: string;
    decisionExplanation: string;
    limitations: string[];
    runStatus:
      | 'idle'
      | 'planning'
      | 'awaiting_approval'
      | 'running'
      | 'completed'
      | 'partial'
      | 'cancelled'
      | 'failed';
    steps: AgentStep[];
    finalSynthesis: string;
    updatedAt: number;
  } | null;
  approvals: ApprovalRequestItem[];
  integrations: {
    gmail: {
      oauthConfigured: boolean;
      scopes: string[];
      mode: string;
    };
    whatsapp: {
      deepLinkAvailable: boolean;
      businessApiConfigured: boolean;
      mode: string;
      note: string;
    };
    android: {
      webIntentsAvailable: boolean;
      companionConnected: boolean;
      note: string;
    };
  };
}

export interface AgentMemoryItem {
  id: string;
  category: 'preference' | 'profile' | 'goal' | 'constraint';
  key: string;
  value: string;
  createdAt: number;
  updatedAt: number;
}

export interface AgentSuggestedMemory {
  category: 'preference' | 'profile' | 'goal' | 'constraint';
  key: string;
  value: string;
  reason: string;
}

export interface AgentActivityLogItem {
  id: string;
  timestamp: number;
  level: 'info' | 'tool' | 'approval' | 'success' | 'warning' | 'error';
  message: string;
  toolName?: string;
}

export interface AgentToolRegistryInfo {
  id: AgentToolId;
  viewId: Exclude<ViewId, 'dashboard' | 'settings' | 'image-studio' | 'game'>;
  category: 'internal' | 'gmail' | 'whatsapp' | 'android';
  targetApp: 'Prompt1.0 Workspace' | 'Gmail' | 'WhatsApp' | 'Android Device';
  name: string;
  description: string;
  capabilities: string[];
  alwaysRequiresApproval?: boolean;
}

