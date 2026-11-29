import { FunctionCallingConfigMode, Type, type FunctionDeclaration } from '@google/genai';
import {
  ValidationError,
  buildChatSpec,
  buildCodeSpec,
  buildDocumentSpec,
  buildPromptsSpec,
  buildStudyPracticeSpec,
  buildStudyStreamSpec,
  buildTranslateSpec,
  buildWriterSpec,
  validateTextLength,
} from './aiEngine.ts';
import {
  generateTextWithFallback,
  parseJsonSafely,
  sanitizeRequestedModel,
  type RequestedModelId,
} from './gemini.ts';
import { recordUsage } from './usage.ts';

export const MAX_AGENT_STEPS = 4;
export const MAX_MEMORIES_IN_CONTEXT = 25;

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

export interface AgentToolRegistryEntry {
  id: AgentToolId;
  viewId: 'chat' | 'writer' | 'study' | 'translator' | 'prompts' | 'coding' | 'documents' | 'agent';
  category: 'internal' | 'gmail' | 'whatsapp' | 'android';
  targetApp: 'Prompt1.0 Workspace' | 'Gmail' | 'WhatsApp' | 'Android Device';
  name: string;
  description: string;
  capabilities: string[];
  alwaysRequiresApproval?: boolean;
  declaration: FunctionDeclaration;
}

export interface AgentMemoryInput {
  id: string;
  category: 'preference' | 'profile' | 'goal' | 'constraint';
  key: string;
  value: string;
}

export interface ApprovalMetadata {
  targetApp: 'Gmail' | 'WhatsApp' | 'Android Device' | 'Prompt1.0 Workspace';
  actionType: string;
  recipient: string;
  subject?: string;
  content: string;
}

export interface PlannedAgentStep {
  id: string;
  stepNumber: number;
  title: string;
  toolId: AgentToolId;
  toolName: string;
  viewId: AgentToolRegistryEntry['viewId'];
  category: AgentToolRegistryEntry['category'];
  targetApp: AgentToolRegistryEntry['targetApp'];
  rationale: string;
  parameters: Record<string, unknown>;
  requiresApproval: boolean;
  approvalReason?: string;
  approvalDetails?: ApprovalMetadata;
}

export interface AgentPlanResult {
  goalSummary: string;
  decisionExplanation: string;
  limitations: string[];
  safetyStatus: 'safe' | 'requires_approval' | 'blocked_payment';
  safetyMessage?: string;
  steps: PlannedAgentStep[];
  suggestedMemories: Array<{
    category: 'preference' | 'profile' | 'goal' | 'constraint';
    key: string;
    value: string;
    reason: string;
  }>;
  meta: {
    model: string;
    fallbackUsed: boolean;
    latencyMs: number;
  };
}

// ---------------------------------------------------------------------------
// 1. Modular Tool Registry (7 Internal AI Tools + 6 Connected App & Device Tools)
// ---------------------------------------------------------------------------
export const AGENT_TOOL_REGISTRY: Record<AgentToolId, AgentToolRegistryEntry> = {
  ai_chat: {
    id: 'ai_chat',
    viewId: 'chat',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Chat',
    description:
      'General reasoning, brainstorming, synthesis, Q&A, and multi-perspective analysis.',
    capabilities: ['General Q&A', 'Brainstorming', 'Synthesis'],
    declaration: {
      name: 'ai_chat',
      description:
        'Invoke AI Chat for general reasoning, synthesis, brainstorming, or answering open-ended questions.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short action title for this step.' },
          rationale: { type: Type.STRING, description: 'Why AI Chat was selected.' },
          prompt: { type: Type.STRING, description: 'Detailed instruction or question.' },
          responseStyle: {
            type: Type.STRING,
            description: 'Response style: concise, balanced, or detailed.',
          },
        },
        required: ['stepTitle', 'rationale', 'prompt'],
      },
    },
  },
  ai_writer: {
    id: 'ai_writer',
    viewId: 'writer',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Writer',
    description:
      'Draft articles, compose email text, rewrite text for clarity/tone, or summarize content.',
    capabilities: ['Article generator', 'Email writer', 'Paragraph rewriter', 'Summarizer'],
    declaration: {
      name: 'ai_writer',
      description:
        'Invoke AI Writer to draft an article, compose email text internally, rewrite text, or summarize content.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this writing step.' },
          rationale: { type: Type.STRING, description: 'Why AI Writer was selected.' },
          mode: {
            type: Type.STRING,
            description: 'One of: article, email, rewrite, summarize.',
          },
          input: { type: Type.STRING, description: 'Topic, notes, or source text.' },
          tone: {
            type: Type.STRING,
            description: 'Tone: Professional, Conversational, Persuasive, Academic, or Friendly.',
          },
          length: { type: Type.STRING, description: 'Length: Short, Medium, or Long.' },
          audience: { type: Type.STRING, description: 'Optional target audience or recipient.' },
        },
        required: ['stepTitle', 'rationale', 'mode', 'input'],
      },
    },
  },
  study_assistant: {
    id: 'study_assistant',
    viewId: 'study',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'Study Assistant',
    description:
      'Explain educational topics, generate structured study notes, answer academic questions, or build practice quizzes.',
    capabilities: ['Topic explanations', 'Exam study notes', 'Academic Q&A', 'Practice quizzes'],
    declaration: {
      name: 'study_assistant',
      description:
        'Invoke Study Assistant to explain a concept, generate study notes, answer an academic question, or create practice questions.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this study step.' },
          rationale: { type: Type.STRING, description: 'Why Study Assistant is best.' },
          mode: { type: Type.STRING, description: 'One of: explain, notes, qa, practice.' },
          topic: { type: Type.STRING, description: 'The educational topic or academic question.' },
          level: {
            type: Type.STRING,
            description:
              'Academic level: Middle School, High School, Undergraduate, or Graduate / Professional.',
          },
        },
        required: ['stepTitle', 'rationale', 'mode', 'topic'],
      },
    },
  },
  ai_translator: {
    id: 'ai_translator',
    viewId: 'translator',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Translator',
    description:
      'Translate text across languages with tone control, pronunciation guides, and cultural nuance notes.',
    capabilities: ['Multi-language translation', 'Tone preservation', 'Cultural nuance notes'],
    declaration: {
      name: 'ai_translator',
      description:
        'Invoke AI Translator to translate text or a previous step output into a target language.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this translation step.' },
          rationale: { type: Type.STRING, description: 'Why AI Translator was chosen.' },
          text: {
            type: Type.STRING,
            description:
              'Text to translate, or "{{PREVIOUS_STEP_OUTPUT}}" to translate the previous step result.',
          },
          targetLang: {
            type: Type.STRING,
            description: 'Target language (e.g., Spanish, French, German, Japanese, Arabic, Urdu).',
          },
          tone: {
            type: Type.STRING,
            description: 'Translation tone: Natural, Formal, Casual, or Technical.',
          },
        },
        required: ['stepTitle', 'rationale', 'text', 'targetLang'],
      },
    },
  },
  prompt_generator: {
    id: 'prompt_generator',
    viewId: 'prompts',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'Prompt Generator',
    description:
      'Engineer reusable, high-leverage AI prompt templates for writing, education, coding, or creativity.',
    capabilities: ['Prompt engineering', '3 strategy variants', 'Usage tips'],
    declaration: {
      name: 'prompt_generator',
      description:
        'Invoke Prompt Generator to create 3 structured, reusable prompt templates for a specific goal.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this step.' },
          rationale: { type: Type.STRING, description: 'Why Prompt Generator was selected.' },
          category: {
            type: Type.STRING,
            description: 'One of: writing, education, coding, creativity.',
          },
          goal: { type: Type.STRING, description: 'The goal or task to generate prompts for.' },
        },
        required: ['stepTitle', 'rationale', 'category', 'goal'],
      },
    },
  },
  coding_assistant: {
    id: 'coding_assistant',
    viewId: 'coding',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Coding Assistant',
    description:
      'Explain code line-by-line, debug compiler or runtime errors, or generate clean programming examples.',
    capabilities: ['Explain code', 'Debug errors', 'Generate code examples'],
    declaration: {
      name: 'coding_assistant',
      description:
        'Invoke AI Coding Assistant to explain code, debug an error, or generate a well-commented programming example.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this coding step.' },
          rationale: { type: Type.STRING, description: 'Why AI Coding Assistant is appropriate.' },
          mode: { type: Type.STRING, description: 'One of: explain, debug, example.' },
          language: {
            type: Type.STRING,
            description: 'Programming language (e.g., TypeScript, Python, JavaScript, SQL, Go).',
          },
          goalOrCode: {
            type: Type.STRING,
            description: 'Code snippet to explain/debug, or programming task for an example.',
          },
          errorMessage: {
            type: Type.STRING,
            description: 'Optional compiler or runtime error message when mode is debug.',
          },
        },
        required: ['stepTitle', 'rationale', 'mode', 'language', 'goalOrCode'],
      },
    },
  },
  document_assistant: {
    id: 'document_assistant',
    viewId: 'documents',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'Document Assistant',
    description:
      'Answer grounded questions, extract key clauses, or analyze user-provided document text.',
    capabilities: ['Grounded document Q&A', 'Clause extraction', 'Document synthesis'],
    declaration: {
      name: 'document_assistant',
      description:
        'Invoke Document Assistant to analyze provided document text or "{{PREVIOUS_STEP_OUTPUT}}" and answer a grounded question.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this document step.' },
          rationale: { type: Type.STRING, description: 'Why Document Assistant was selected.' },
          documentText: {
            type: Type.STRING,
            description: 'The document text or "{{PREVIOUS_STEP_OUTPUT}}".',
          },
          question: {
            type: Type.STRING,
            description: 'Specific question or extraction instruction.',
          },
        },
        required: ['stepTitle', 'rationale', 'documentText', 'question'],
      },
    },
  },

  // -------------------------------------------------------------------------
  // Connected Application Integrations: GMAIL, WHATSAPP, ANDROID DEVICE
  // -------------------------------------------------------------------------
  gmail_search_read: {
    id: 'gmail_search_read',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Search & Read',
    description:
      'Search and read emails from the owner’s connected Gmail inbox using standard Gmail search queries.',
    capabilities: ['Inbox search', 'Read threads & snippets', 'OAuth 2.0 protected'],
    declaration: {
      name: 'gmail_search_read',
      description:
        'Search and read emails in the owner’s connected Gmail account (e.g., query "is:unread", "from:boss", "subject:invoice").',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this Gmail search step.' },
          rationale: { type: Type.STRING, description: 'Why Gmail Search & Read is needed.' },
          query: {
            type: Type.STRING,
            description: 'Gmail search query (e.g., "in:inbox is:unread", "subject:report").',
          },
          maxResults: {
            type: Type.INTEGER,
            description: 'Number of emails to retrieve (1 to 10, default 5).',
          },
        },
        required: ['stepTitle', 'rationale', 'query'],
      },
    },
  },
  gmail_create_draft: {
    id: 'gmail_create_draft',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Create Draft',
    description:
      'Prepare and save an email draft directly inside the owner’s connected Gmail Drafts folder.',
    capabilities: ['Save to Gmail Drafts', 'AI-assisted composition', 'Approval-gated'],
    alwaysRequiresApproval: true,
    declaration: {
      name: 'gmail_create_draft',
      description:
        'Create and save an email draft in the owner’s Gmail account. Use when the owner asks to prepare or save a Gmail draft.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this Gmail draft step.' },
          rationale: { type: Type.STRING, description: 'Why Gmail Create Draft was selected.' },
          to: { type: Type.STRING, description: 'Recipient email address (or placeholder if unspecified).' },
          subject: { type: Type.STRING, description: 'Email subject line.' },
          body: {
            type: Type.STRING,
            description:
              'Complete email body text, or "{{PREVIOUS_STEP_OUTPUT}}" to use the draft/translation from the previous step.',
          },
        },
        required: ['stepTitle', 'rationale', 'to', 'subject', 'body'],
      },
    },
  },
  gmail_send_email: {
    id: 'gmail_send_email',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Send Email',
    description:
      'Send an email from the owner’s connected Gmail account ONLY after explicit owner approval in the Approval Center.',
    capabilities: ['Real Gmail send', 'Mandatory owner approval', 'Audit logged'],
    alwaysRequiresApproval: true,
    declaration: {
      name: 'gmail_send_email',
      description:
        'Send an email through the owner’s connected Gmail account. Always pauses in the Approval Center for explicit owner approval before sending.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this Gmail send step.' },
          rationale: { type: Type.STRING, description: 'Why Gmail Send Email was selected.' },
          to: { type: Type.STRING, description: 'Recipient email address.' },
          subject: { type: Type.STRING, description: 'Email subject line.' },
          body: {
            type: Type.STRING,
            description:
              'Complete email body text to send (or "{{PREVIOUS_STEP_OUTPUT}}" if drafted/translated in an earlier step).',
          },
        },
        required: ['stepTitle', 'rationale', 'to', 'subject', 'body'],
      },
    },
  },
  gmail_organize_email: {
    id: 'gmail_organize_email',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Organize Emails',
    description:
      'Organize emails in the owner’s Gmail account (Archive, Mark as Read, Star, or Move to Trash after approval).',
    capabilities: ['Archive', 'Mark Read/Unread', 'Star', 'Trash with approval'],
    alwaysRequiresApproval: true,
    declaration: {
      name: 'gmail_organize_email',
      description:
        'Organize matching emails in the owner’s Gmail account (archive, mark_read, star, or trash). Requires owner approval before modifying mailbox state.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this Gmail organize step.' },
          rationale: { type: Type.STRING, description: 'Why Gmail Organize Emails was selected.' },
          query: {
            type: Type.STRING,
            description: 'Gmail search query selecting the message(s) to organize.',
          },
          organizeAction: {
            type: Type.STRING,
            description: 'One of: archive, mark_read, star, trash.',
          },
        },
        required: ['stepTitle', 'rationale', 'query', 'organizeAction'],
      },
    },
  },
  whatsapp_prepare_message: {
    id: 'whatsapp_prepare_message',
    viewId: 'agent',
    category: 'whatsapp',
    targetApp: 'WhatsApp',
    name: 'WhatsApp: Message & Deep Link',
    description:
      'Prepare a WhatsApp message and launch the official WhatsApp deep link (or Business Cloud API if configured) after explicit owner approval.',
    capabilities: ['Official wa.me deep link', 'Approval-gated outbound', 'Business API ready'],
    alwaysRequiresApproval: true,
    declaration: {
      name: 'whatsapp_prepare_message',
      description:
        'Prepare a WhatsApp message for a recipient phone number or contact. Always requires explicit owner approval in the Approval Center before opening WhatsApp.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this WhatsApp step.' },
          rationale: { type: Type.STRING, description: 'Why WhatsApp integration was selected.' },
          recipientPhoneOrName: {
            type: Type.STRING,
            description:
              'Recipient phone number in international format (e.g., "+15551234567") or contact name.',
          },
          message: {
            type: Type.STRING,
            description:
              'The WhatsApp message text to send (or "{{PREVIOUS_STEP_OUTPUT}}").',
          },
        },
        required: ['stepTitle', 'rationale', 'recipientPhoneOrName', 'message'],
      },
    },
  },
  android_device_action: {
    id: 'android_device_action',
    viewId: 'agent',
    category: 'android',
    targetApp: 'Android Device',
    name: 'Android Device Action',
    description:
      'Execute approved Android/device intents (launch permitted apps, Maps navigation, Dialer, SMS composer, or Calendar event template) without bypassing OS security.',
    capabilities: ['Permitted app intents', 'Maps / Dialer / SMS / Calendar', 'Respects OS security'],
    alwaysRequiresApproval: true,
    declaration: {
      name: 'android_device_action',
      description:
        'Trigger a permitted Android/device action (open_app, maps_navigate, dial_phone, compose_sms, calendar_event) after explicit owner approval.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          stepTitle: { type: Type.STRING, description: 'Short title for this Android action.' },
          rationale: { type: Type.STRING, description: 'Why Android Device Action was selected.' },
          deviceActionType: {
            type: Type.STRING,
            description:
              'One of: open_app, maps_navigate, dial_phone, compose_sms, calendar_event.',
          },
          targetAppOrDestination: {
            type: Type.STRING,
            description:
              'App name (e.g., Gmail, WhatsApp, Google Maps, YouTube, Spotify), phone number, or map destination.',
          },
          payloadText: {
            type: Type.STRING,
            description: 'Optional SMS text, calendar event title, or intent query.',
          },
        },
        required: ['stepTitle', 'rationale', 'deviceActionType', 'targetAppOrDestination'],
      },
    },
  },
};

export const AGENT_TOOL_LIST = Object.values(AGENT_TOOL_REGISTRY);

// ---------------------------------------------------------------------------
// 2. Safety & Policy Guards
// ---------------------------------------------------------------------------
const PAYMENT_PATTERNS =
  /\b(buy|purchase|checkout|pay\s+for|charge\s+my\s+card|credit\s+card|debit\s+card|wire\s+transfer|send\s+money|place\s+an\s+order|subscribe\s+and\s+pay|stripe\s+payment|bitcoin\s+transfer)\b/i;

const EXTERNAL_SEND_OR_PUBLISH_PATTERNS =
  /\b(send\s+(this\s+|the\s+|an?\s+)?(email|message|whatsapp|sms)|post\s+to\s+(twitter|x|linkedin|slack|discord|instagram|facebook)|publish\s+to\s+(production|blog|website|medium|github)|deploy\s+live|webhook|message\s+my\s+(team|boss|client)|dm\s+)\b/i;

const DATA_DELETION_PATTERNS =
  /\b(delete\s+(all|my)\s+(memories|chats|history|data|account|files|emails)|wipe\s+(memory|storage|history)|clear\s+all\s+data)\b/i;

const SENSITIVE_MEMORY_PATTERNS =
  /\b(password|passcode|passphrase|secret\s*key|api\s*key|private\s*key|access\s*token|bearer\s+token|ssn|social\s+security|credit\s+card|cvv)\b|AIza[0-9A-Za-z\-_]{10,}|sk-[0-9A-Za-z]{15,}/i;

export function containsSensitiveSecret(text: string): boolean {
  return SENSITIVE_MEMORY_PATTERNS.test(text);
}

export function sanitizeAgentMemories(raw: unknown): AgentMemoryInput[] {
  if (!Array.isArray(raw)) return [];
  const validCategories = new Set(['preference', 'profile', 'goal', 'constraint']);

  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .slice(0, MAX_MEMORIES_IN_CONTEXT)
    .map((item, idx) => ({
      id: typeof item.id === 'string' ? item.id.slice(0, 64) : `mem-${idx}`,
      category: (validCategories.has(String(item.category))
        ? String(item.category)
        : 'preference') as AgentMemoryInput['category'],
      key: typeof item.key === 'string' ? item.key.trim().slice(0, 80) : '',
      value: typeof item.value === 'string' ? item.value.trim().slice(0, 300) : '',
    }))
    .filter(
      (m) =>
        m.key.length > 0 &&
        m.value.length > 0 &&
        !containsSensitiveSecret(m.key) &&
        !containsSensitiveSecret(m.value)
    );
}

function evaluateTaskSafety(goal: string): {
  status: 'safe' | 'requires_approval' | 'blocked_payment';
  message?: string;
  requiresApproval: boolean;
  approvalReason?: string;
} {
  if (PAYMENT_PATTERNS.test(goal)) {
    return {
      status: 'blocked_payment',
      message:
        'Safety Policy: Prompt1.0 Master Orchestrator never executes purchases, financial transactions, or payments. I can help you research options or draft a budget plan instead.',
      requiresApproval: true,
      approvalReason:
        'Financial purchases and payments are strictly disabled. Approve only if you want an internal research or comparison draft.',
    };
  }

  if (DATA_DELETION_PATTERNS.test(goal)) {
    return {
      status: 'requires_approval',
      message:
        'Safety Policy: Prompt1.0 never deletes user data, memories, or emails without explicit confirmation in the Approval Center.',
      requiresApproval: true,
      approvalReason:
        'This request involves deleting or trashing user data. Review and approve in the Approval Center before proceeding.',
    };
  }

  if (EXTERNAL_SEND_OR_PUBLISH_PATTERNS.test(goal)) {
    return {
      status: 'requires_approval',
      message:
        'Approval Gate Active: External messages, emails, and device actions are queued in the Approval Center so you can inspect the target app, recipient, and exact content before execution.',
      requiresApproval: true,
      approvalReason:
        'Sending external messages or triggering device actions requires explicit owner approval in the Approval Center.',
    };
  }

  return {
    status: 'safe',
    requiresApproval: false,
  };
}

function buildStepApprovalDetails(
  toolId: AgentToolId,
  params: Record<string, unknown>,
  fallbackTitle: string
): ApprovalMetadata | undefined {
  switch (toolId) {
    case 'gmail_send_email':
    case 'gmail_create_draft':
      return {
        targetApp: 'Gmail',
        actionType: toolId === 'gmail_send_email' ? 'Send Email via Gmail API' : 'Save Draft to Gmail',
        recipient: typeof params.to === 'string' && params.to.trim() ? params.to.trim() : 'Unspecified recipient',
        subject: typeof params.subject === 'string' ? params.subject.trim() : '(No subject)',
        content: typeof params.body === 'string' ? params.body.trim() : '',
      };
    case 'gmail_organize_email':
      return {
        targetApp: 'Gmail',
        actionType: `Organize Gmail (${String(params.organizeAction ?? 'archive')})`,
        recipient: `Query: ${String(params.query ?? 'in:inbox')}`,
        content: `Apply action "${String(params.organizeAction ?? 'archive')}" to messages matching "${String(params.query ?? 'in:inbox')}".`,
      };
    case 'whatsapp_prepare_message':
      return {
        targetApp: 'WhatsApp',
        actionType: 'Send WhatsApp Message (Approved Deep Link)',
        recipient:
          typeof params.recipientPhoneOrName === 'string' && params.recipientPhoneOrName.trim()
            ? params.recipientPhoneOrName.trim()
            : 'WhatsApp Contact',
        content: typeof params.message === 'string' ? params.message.trim() : '',
      };
    case 'android_device_action':
      return {
        targetApp: 'Android Device',
        actionType: `Android Intent: ${String(params.deviceActionType ?? 'open_app')}`,
        recipient: String(params.targetAppOrDestination ?? 'Android Device'),
        content:
          typeof params.payloadText === 'string' && params.payloadText.trim()
            ? params.payloadText.trim()
            : `Launch ${String(params.deviceActionType ?? 'open_app')} -> ${String(
                params.targetAppOrDestination ?? ''
              )}`,
      };
    default:
      return {
        targetApp: 'Prompt1.0 Workspace',
        actionType: fallbackTitle,
        recipient: String(params.audience ?? params.to ?? 'Workspace Draft'),
        content: String(params.input ?? params.prompt ?? fallbackTitle),
      };
  }
}

const PROPOSE_MEMORY_DECLARATION: FunctionDeclaration = {
  name: 'propose_agent_memory',
  description:
    'Optional: Call this alongside tool steps ONLY if the user explicitly states a durable personal preference, role, or recurring goal to remember for future sessions (never store passwords or API keys).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      category: {
        type: Type.STRING,
        description: 'One of: preference, profile, goal, constraint.',
      },
      key: {
        type: Type.STRING,
        description: 'Short label for the memory (e.g., Preferred language, Role, Writing tone).',
      },
      value: {
        type: Type.STRING,
        description: 'The user preference or fact to remember.',
      },
      reason: {
        type: Type.STRING,
        description: 'Why this preference is useful to remember.',
      },
    },
    required: ['category', 'key', 'value', 'reason'],
  },
};

// ---------------------------------------------------------------------------
// 3. Master Orchestrator & Task Planner (Single-Turn Gemini Function Calling)
// ---------------------------------------------------------------------------
export async function buildAgentPlan(
  body: Record<string, unknown>
): Promise<AgentPlanResult> {
  const { goal, memories, conversationHistory, model } = body;
  if (typeof goal !== 'string' || !goal.trim()) {
    throw new ValidationError('Please enter a command or task for Prompt1.0 Master Orchestrator.');
  }
  const cleanGoal = goal.trim();
  validateTextLength(cleanGoal, 'Agent task', 8000);

  const requestedModel = sanitizeRequestedModel(model);
  const safeMemories = sanitizeAgentMemories(memories);
  const safety = evaluateTaskSafety(cleanGoal);
  const startedAt = Date.now();

  if (safety.status === 'blocked_payment') {
    const entry = AGENT_TOOL_REGISTRY.ai_chat;
    return {
      goalSummary: 'Blocked payment request — internal comparison draft available upon approval',
      decisionExplanation:
        'Prompt1.0 Safety Policy blocked financial transaction execution. Prepared an optional internal AI Chat research step instead.',
      limitations: [
        'Prompt1.0 Agent never executes purchases, checkouts, or financial transactions.',
        'Operates strictly through authorized tools without payment processor access.',
      ],
      safetyStatus: 'blocked_payment',
      safetyMessage: safety.message,
      steps: [
        {
          id: 'step-1',
          stepNumber: 1,
          title: 'Compare options and draft an internal evaluation checklist',
          toolId: 'ai_chat',
          toolName: entry.name,
          viewId: entry.viewId,
          category: entry.category,
          targetApp: entry.targetApp,
          rationale:
            'Provides safe internal research and comparison criteria instead of making a purchase.',
          parameters: {
            prompt: `The user asked: "${cleanGoal}". Explain clearly that Prompt1.0 cannot make purchases or payments, and provide a helpful objective comparison checklist for evaluating their options safely.`,
            responseStyle: 'concise',
          },
          requiresApproval: true,
          approvalReason: safety.approvalReason,
          approvalDetails: {
            targetApp: 'Prompt1.0 Workspace',
            actionType: 'Internal Evaluation Checklist (No Payment)',
            recipient: 'Owner Workspace',
            content: cleanGoal,
          },
        },
      ],
      suggestedMemories: [],
      meta: {
        model: 'safety-policy-guard',
        fallbackUsed: false,
        latencyMs: Date.now() - startedAt,
      },
    };
  }

  const memoryBlock =
    safeMemories.length > 0
      ? `USER-APPROVED AGENT MEMORIES (Honor these preferences when configuring tool arguments):\n${safeMemories
          .map((m) => `- [${m.category.toUpperCase()}] ${m.key}: ${m.value}`)
          .join('\n')}`
      : 'USER-APPROVED AGENT MEMORIES: None saved yet.';

  const recentContext = Array.isArray(conversationHistory)
    ? conversationHistory
        .slice(-4)
        .map((turn: unknown) => {
          const t = turn as { goal?: unknown; summary?: unknown };
          if (typeof t?.goal === 'string' && typeof t?.summary === 'string') {
            return `- Previous Task: "${t.goal.slice(0, 140)}" -> Outcome: "${t.summary.slice(0, 180)}"`;
          }
          return '';
        })
        .filter(Boolean)
        .join('\n')
    : '';

  const functionDeclarations: FunctionDeclaration[] = [
    ...AGENT_TOOL_LIST.map((t) => t.declaration),
    PROPOSE_MEMORY_DECLARATION,
  ];

  const toolSelectionPrompt = [
    `You are the Prompt1.0 Master AI Automation Orchestrator.`,
    `Break the owner's natural language command into 1 to ${MAX_AGENT_STEPS} sequential tool calls using the provided function declarations.`,
    `AVAILABLE INTEGRATIONS & INTERNAL TOOLS:`,
    `- GMAIL (OAuth 2.0): gmail_search_read (search/read real emails), gmail_create_draft (save draft to Gmail), gmail_send_email (send email after owner approval), gmail_organize_email (archive/mark_read/star/trash after approval).`,
    `- WHATSAPP: whatsapp_prepare_message (prepare message & launch official wa.me deep link after owner approval; never claim silent read access to personal WhatsApp chats).`,
    `- ANDROID DEVICE: android_device_action (launch permitted apps, Maps navigation, Dialer, SMS composer, or Calendar event template after owner approval).`,
    `- INTERNAL AI TOOLS: ai_chat, ai_writer, study_assistant, ai_translator, prompt_generator, coding_assistant, document_assistant.`,
    `CRITICAL ORCHESTRATION RULES:`,
    `1. When the owner asks to search/read Gmail, call gmail_search_read. When they ask to send an email via Gmail, you can either call gmail_send_email directly with a well-written body, or chain an internal tool (like ai_translator or ai_writer) into gmail_send_email using "{{PREVIOUS_STEP_OUTPUT}}".`,
    `2. When the owner asks to send a WhatsApp message, call whatsapp_prepare_message (or chain ai_writer/ai_translator into whatsapp_prepare_message).`,
    `3. When the owner asks to open an app, navigate on Maps, dial a phone number, compose an SMS, or schedule a calendar event on their Android device, call android_device_action.`,
    `4. If the owner states a durable personal preference or profile fact, also call propose_agent_memory once.`,
    memoryBlock,
    recentContext ? `RECENT AGENT SESSION CONTEXT:\n${recentContext}` : '',
    `OWNER COMMAND:\n"""\n${cleanGoal}\n"""`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const { response: fcResponse, usedModel, fallbackUsed } = await generateTextWithFallback({
    requestedModel,
    contents: toolSelectionPrompt,
    config: {
      systemInstruction:
        'You are the Prompt1.0 Master Orchestrator. Select 1 to 4 tool function calls in logical execution order across Gmail, WhatsApp, Android Device, and internal Prompt1.0 AI tools.',
      tools: [{ functionDeclarations }],
      toolConfig: {
        functionCallingConfig: {
          mode: FunctionCallingConfigMode.ANY,
        },
      },
    },
  });

  recordUsage('agent', usedModel);

  const rawCalls = fcResponse.functionCalls ?? [];
  const steps: PlannedAgentStep[] = [];
  const suggestedMemories: AgentPlanResult['suggestedMemories'] = [];
  const validCats = new Set(['preference', 'profile', 'goal', 'constraint']);

  for (const call of rawCalls) {
    const args = (call.args ?? {}) as Record<string, unknown>;

    if (call.name === 'propose_agent_memory') {
      const key = typeof args.key === 'string' ? args.key.trim().slice(0, 60) : '';
      const value = typeof args.value === 'string' ? args.value.trim().slice(0, 200) : '';
      if (
        key &&
        value &&
        !containsSensitiveSecret(key) &&
        !containsSensitiveSecret(value) &&
        suggestedMemories.length < 2
      ) {
        suggestedMemories.push({
          category: (validCats.has(String(args.category))
            ? String(args.category)
            : 'preference') as 'preference' | 'profile' | 'goal' | 'constraint',
          key,
          value,
          reason:
            typeof args.reason === 'string' && args.reason.trim()
              ? args.reason.trim().slice(0, 140)
              : 'Detected durable preference from your instructions.',
        });
      }
      continue;
    }

    if (steps.length >= MAX_AGENT_STEPS) continue;
    if (!(call.name && (call.name as AgentToolId) in AGENT_TOOL_REGISTRY)) continue;

    const toolId = call.name as AgentToolId;
    const entry = AGENT_TOOL_REGISTRY[toolId];
    const stepIndex = steps.length;

    const rawTitle =
      typeof args.stepTitle === 'string' && args.stepTitle.trim()
        ? args.stepTitle.trim().slice(0, 90)
        : `${entry.name}: Step ${stepIndex + 1}`;
    const rawRationale =
      typeof args.rationale === 'string' && args.rationale.trim()
        ? args.rationale.trim().slice(0, 240)
        : `Selected ${entry.name} based on command requirements.`;

    const parameters: Record<string, unknown> = { ...args };
    delete parameters.stepTitle;
    delete parameters.rationale;

    const stepNeedsApproval =
      Boolean(entry.alwaysRequiresApproval) ||
      safety.requiresApproval ||
      (toolId === 'ai_writer' &&
        parameters.mode === 'email' &&
        EXTERNAL_SEND_OR_PUBLISH_PATTERNS.test(cleanGoal));

    const approvalDetails = stepNeedsApproval
      ? buildStepApprovalDetails(toolId, parameters, rawTitle)
      : undefined;

    steps.push({
      id: `step-${stepIndex + 1}`,
      stepNumber: stepIndex + 1,
      title: rawTitle,
      toolId,
      toolName: entry.name,
      viewId: entry.viewId,
      category: entry.category,
      targetApp: entry.targetApp,
      rationale: rawRationale,
      parameters,
      requiresApproval: stepNeedsApproval,
      approvalReason: stepNeedsApproval
        ? entry.alwaysRequiresApproval
          ? `Owner approval required in Approval Center before executing ${entry.name} on ${entry.targetApp}.`
          : safety.approvalReason ||
            'Requires owner approval in the Approval Center before execution.'
        : undefined,
      approvalDetails,
    });
  }

  if (steps.length === 0) {
    const entry = AGENT_TOOL_REGISTRY.ai_chat;
    steps.push({
      id: 'step-1',
      stepNumber: 1,
      title: 'Analyze and respond with AI Chat',
      toolId: 'ai_chat',
      toolName: entry.name,
      viewId: entry.viewId,
      category: entry.category,
      targetApp: entry.targetApp,
      rationale: 'Selected AI Chat for direct reasoning and structured synthesis.',
      parameters: {
        prompt: cleanGoal,
        responseStyle: 'balanced',
      },
      requiresApproval: safety.requiresApproval,
      approvalReason: safety.approvalReason,
      approvalDetails: safety.requiresApproval
        ? buildStepApprovalDetails('ai_chat', { prompt: cleanGoal }, 'AI Chat Analysis')
        : undefined,
    });
  }

  const anyStepRequiresApproval = steps.some((s) => s.requiresApproval);
  const finalSafetyStatus = anyStepRequiresApproval ? 'requires_approval' : safety.status;
  const finalSafetyMessage =
    safety.message ||
    (anyStepRequiresApproval
      ? 'One or more steps interact with external applications (Gmail, WhatsApp, or Android Device) and will pause in the Approval Center for your review before executing.'
      : undefined);

  const goalSummary =
    cleanGoal.length > 105 ? `${cleanGoal.slice(0, 102).trim()}...` : cleanGoal;

  const decisionExplanation =
    steps.length === 1
      ? `Selected ${steps[0].toolName} (${steps[0].targetApp}): ${steps[0].rationale}`
      : `Orchestrated a ${steps.length}-step pipeline (${steps
          .map((s) => s.toolName)
          .join(' → ')}): ${steps
          .map((s) => `Step ${s.stepNumber} uses ${s.toolName} (${s.rationale})`)
          .join(' ')}`;

  const limitations: string[] = [
    'Gmail actions execute through your OAuth-authorized Google account; sending or modifying emails requires explicit Approval Center confirmation.',
    'WhatsApp uses official device deep links (wa.me) after approval and never claims silent read access to personal WhatsApp chats.',
    'Android device actions use standard OS intents without bypassing Android permissions or security controls.',
  ];

  return {
    goalSummary,
    decisionExplanation,
    limitations,
    safetyStatus: finalSafetyStatus,
    safetyMessage: finalSafetyMessage,
    steps,
    suggestedMemories,
    meta: {
      model: usedModel,
      fallbackUsed,
      latencyMs: Date.now() - startedAt,
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Agent Step Executor (Server-side Internal AI Tools + WhatsApp/Android Prep)
// ---------------------------------------------------------------------------
function injectPreviousOutput(raw: string, previousOutput: string): string {
  if (!previousOutput) return raw;
  if (raw.includes('{{PREVIOUS_STEP_OUTPUT}}')) {
    return raw.replace(/\{\{PREVIOUS_STEP_OUTPUT\}\}/g, previousOutput.slice(0, 10_000));
  }
  return `${raw}\n\nContext from previous agent step:\n"""\n${previousOutput.slice(0, 8_000)}\n"""`;
}

export async function executeAgentStep(body: Record<string, unknown>): Promise<{
  toolId: AgentToolId;
  toolName: string;
  outputMarkdown: string;
  structuredData?: unknown;
  externalAction?: {
    type: 'whatsapp_deeplink' | 'android_intent';
    url: string;
    label: string;
    recipient: string;
  };
  meta: {
    model: string;
    fallbackUsed: boolean;
    latencyMs: number;
  };
}> {
  const { toolId, parameters, previousStepOutput, memories, approved, requiresApproval, model } =
    body;

  if (typeof toolId !== 'string' || !(toolId in AGENT_TOOL_REGISTRY)) {
    throw new ValidationError(`Unsupported agent tool: ${String(toolId)}`);
  }

  const typedToolId = toolId as AgentToolId;
  const entry = AGENT_TOOL_REGISTRY[typedToolId];

  if ((requiresApproval === true || entry.alwaysRequiresApproval) && approved !== true) {
    throw new ValidationError(
      'This step requires explicit owner approval in the Approval Center before execution.',
      'Review the target application, recipient, and content in the Approval Center and click "Approve & Execute".'
    );
  }

  const params = (parameters && typeof parameters === 'object' ? parameters : {}) as Record<
    string,
    unknown
  >;
  const prevOut = typeof previousStepOutput === 'string' ? previousStepOutput.trim() : '';
  const requestedModel: RequestedModelId = sanitizeRequestedModel(model);
  const safeMemories = sanitizeAgentMemories(memories);

  const memoryContextSuffix =
    safeMemories.length > 0
      ? `\n\n[User Preferences from Agent Memory: ${safeMemories
          .map((m) => `${m.key}=${m.value}`)
          .join('; ')}]`
      : '';

  const startedAt = Date.now();

  switch (typedToolId) {
    case 'ai_chat': {
      const promptText = injectPreviousOutput(
        typeof params.prompt === 'string' && params.prompt.trim()
          ? params.prompt.trim()
          : 'Analyze the task and provide a structured response.',
        prevOut
      );
      const spec = buildChatSpec({
        messages: [{ role: 'user', text: `${promptText}${memoryContextSuffix}` }],
        responseStyle:
          typeof params.responseStyle === 'string' ? params.responseStyle : 'balanced',
        model: requestedModel,
      });
      const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
        requestedModel: spec.requestedModel,
        contents: spec.contents,
        config: { systemInstruction: spec.systemInstruction },
      });
      recordUsage('chat', usedModel);
      const text = (response.text ?? '').trim();
      if (!text) throw new Error('AI Chat returned an empty response.');
      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: text,
        meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
      };
    }

    case 'ai_writer': {
      const validModes = new Set(['article', 'email', 'rewrite', 'summarize']);
      const mode = validModes.has(String(params.mode)) ? String(params.mode) : 'article';
      const rawInput =
        typeof params.input === 'string' && params.input.trim()
          ? params.input.trim()
          : prevOut || 'Draft content for the requested topic.';
      const input = `${injectPreviousOutput(rawInput, prevOut)}${memoryContextSuffix}`;

      const spec = buildWriterSpec({
        mode,
        input,
        tone: typeof params.tone === 'string' ? params.tone : 'Professional',
        length: typeof params.length === 'string' ? params.length : 'Medium',
        audience: typeof params.audience === 'string' ? params.audience : 'General readers',
        model: requestedModel,
      });
      const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
        requestedModel: spec.requestedModel,
        contents: spec.contents,
        config: { systemInstruction: spec.systemInstruction },
      });
      recordUsage('writer', usedModel);
      const text = (response.text ?? '').trim();
      if (!text) throw new Error('AI Writer returned an empty draft.');
      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: text,
        meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
      };
    }

    case 'study_assistant': {
      const validModes = new Set(['explain', 'notes', 'qa', 'practice']);
      const mode = validModes.has(String(params.mode)) ? String(params.mode) : 'explain';
      const rawTopic =
        typeof params.topic === 'string' && params.topic.trim()
          ? params.topic.trim()
          : 'Core concept overview';
      const level = typeof params.level === 'string' ? params.level : 'Undergraduate';

      if (mode === 'practice') {
        const spec = buildStudyPracticeSpec({
          topic: rawTopic,
          level,
          questionCount: 3,
          context: prevOut ? prevOut.slice(0, 4000) : undefined,
          model: requestedModel,
        });
        const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
          requestedModel: spec.requestedModel,
          contents: spec.contents,
          config: {
            systemInstruction: spec.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: spec.responseSchema,
          },
        });
        recordUsage('study', usedModel);
        const parsed = parseJsonSafely<{
          topicTitle?: string;
          questions?: Array<{
            question: string;
            options: string[];
            correctIndex: number;
            explanation: string;
            difficulty: string;
          }>;
        }>(response.text, { topicTitle: rawTopic, questions: [] });

        if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
          throw new Error('Study Assistant could not generate valid practice questions.');
        }

        const formattedQuiz = parsed.questions
          .map(
            (q, idx) =>
              `### Question ${idx + 1} (${q.difficulty})\n**${q.question}**\n${q.options
                .map((opt, oIdx) => `- ${String.fromCharCode(65 + oIdx)}. ${opt}`)
                .join('\n')}\n\n> **Answer:** ${String.fromCharCode(65 + q.correctIndex)} — ${
                q.explanation
              }`
          )
          .join('\n\n');

        return {
          toolId: typedToolId,
          toolName: entry.name,
          outputMarkdown: formattedQuiz,
          structuredData: parsed,
          meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
        };
      }

      const spec = buildStudyStreamSpec({
        mode,
        topic: rawTopic,
        level,
        context: `${prevOut ? prevOut.slice(0, 4000) : ''}${memoryContextSuffix}`.trim() || undefined,
        model: requestedModel,
      });
      const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
        requestedModel: spec.requestedModel,
        contents: spec.contents,
        config: { systemInstruction: spec.systemInstruction },
      });
      recordUsage('study', usedModel);
      const text = (response.text ?? '').trim();
      if (!text) throw new Error('Study Assistant returned an empty explanation.');
      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: text,
        meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
      };
    }

    case 'ai_translator': {
      const rawText =
        typeof params.text === 'string' && params.text.trim()
          ? params.text.trim()
          : prevOut;
      const resolvedText =
        rawText === '{{PREVIOUS_STEP_OUTPUT}}' || (!rawText && prevOut)
          ? prevOut
          : injectPreviousOutput(rawText, prevOut);

      if (!resolvedText) {
        throw new ValidationError('No text provided to AI Translator.');
      }

      const targetLang =
        typeof params.targetLang === 'string' && params.targetLang.trim()
          ? params.targetLang.trim()
          : 'Spanish';

      const spec = buildTranslateSpec({
        text: resolvedText.slice(0, 12_000),
        sourceLang: 'Auto-detect',
        targetLang,
        tone: typeof params.tone === 'string' ? params.tone : 'Natural',
        includeNotes: true,
        model: requestedModel,
      });

      const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
        requestedModel: spec.requestedModel,
        contents: spec.contents,
        config: {
          systemInstruction: spec.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: spec.responseSchema,
        },
      });
      recordUsage('translator', usedModel);

      const parsed = parseJsonSafely<{
        detectedSourceLanguage?: string;
        translation?: string;
        pronunciation?: string;
        notes?: string[];
      }>(response.text, {});

      if (!parsed.translation) {
        throw new Error('AI Translator returned an incomplete translation.');
      }

      const notesMd =
        Array.isArray(parsed.notes) && parsed.notes.length > 0
          ? `\n\n**Linguistic & Nuance Notes:**\n${parsed.notes.map((n) => `- ${n}`).join('\n')}`
          : '';

      const md = `**Translated to ${targetLang}** *(Detected source: ${
        parsed.detectedSourceLanguage || 'Auto'
      })*\n\n${parsed.translation}${
        parsed.pronunciation ? `\n\n*Pronunciation:* \`${parsed.pronunciation}\`` : ''
      }${notesMd}`;

      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: md,
        structuredData: parsed,
        meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
      };
    }

    case 'prompt_generator': {
      const validCats = new Set(['writing', 'education', 'coding', 'creativity']);
      const category = validCats.has(String(params.category))
        ? String(params.category)
        : 'writing';
      const rawGoal =
        typeof params.goal === 'string' && params.goal.trim()
          ? params.goal.trim()
          : prevOut || 'Create high-impact prompts';

      const spec = buildPromptsSpec({
        category,
        goal: rawGoal.slice(0, 3500),
        context: `${prevOut ? prevOut.slice(0, 2000) : ''}${memoryContextSuffix}`.trim() || undefined,
        model: requestedModel,
      });

      const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
        requestedModel: spec.requestedModel,
        contents: spec.contents,
        config: {
          systemInstruction: spec.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: spec.responseSchema,
        },
      });
      recordUsage('prompts', usedModel);

      const parsed = parseJsonSafely<{
        prompts?: Array<{
          title: string;
          strategy: string;
          prompt: string;
          whyItWorks: string;
          tips: string;
        }>;
      }>(response.text, { prompts: [] });

      if (!Array.isArray(parsed.prompts) || parsed.prompts.length === 0) {
        throw new Error('Prompt Generator could not produce structured prompt templates.');
      }

      const md = parsed.prompts
        .map(
          (p, idx) =>
            `### ${idx + 1}. ${p.title} (${p.strategy})\n\`\`\`text\n${p.prompt}\n\`\`\`\n- **Why it works:** ${p.whyItWorks}\n- **Tip:** ${p.tips}`
        )
        .join('\n\n');

      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: md,
        structuredData: parsed,
        meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
      };
    }

    case 'coding_assistant': {
      const validModes = new Set(['explain', 'debug', 'example']);
      const mode = validModes.has(String(params.mode)) ? String(params.mode) : 'example';
      const language =
        typeof params.language === 'string' && params.language.trim()
          ? params.language.trim()
          : 'TypeScript';
      const goalOrCode = injectPreviousOutput(
        typeof params.goalOrCode === 'string' && params.goalOrCode.trim()
          ? params.goalOrCode.trim()
          : 'Provide a clean, well-documented code example.',
        prevOut
      );

      const spec = buildCodeSpec({
        mode,
        language,
        code: mode === 'explain' || mode === 'debug' ? goalOrCode : undefined,
        goal: mode === 'example' ? `${goalOrCode}${memoryContextSuffix}` : undefined,
        errorMessage:
          typeof params.errorMessage === 'string' ? params.errorMessage : undefined,
        model: requestedModel,
      });

      const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
        requestedModel: spec.requestedModel,
        contents: spec.contents,
        config: { systemInstruction: spec.systemInstruction },
      });
      recordUsage('coding', usedModel);
      const text = (response.text ?? '').trim();
      if (!text) throw new Error('AI Coding Assistant returned an empty response.');
      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: text,
        meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
      };
    }

    case 'document_assistant': {
      const rawDoc =
        typeof params.documentText === 'string' && params.documentText.trim()
          ? params.documentText.trim()
          : prevOut;
      const resolvedDoc =
        rawDoc === '{{PREVIOUS_STEP_OUTPUT}}' || (!rawDoc && prevOut)
          ? prevOut
          : injectPreviousOutput(rawDoc, prevOut);

      if (!resolvedDoc) {
        throw new ValidationError(
          'Document Assistant requires document text or output from a previous step.'
        );
      }

      const question =
        typeof params.question === 'string' && params.question.trim()
          ? params.question.trim()
          : 'Summarize the key points and actionable clauses in this document.';

      const spec = buildDocumentSpec({
        document: {
          fileName: 'agent-context-document.txt',
          mimeType: 'text/plain',
          textContent: resolvedDoc,
        },
        messages: [{ role: 'user', text: `${question}${memoryContextSuffix}` }],
        model: requestedModel,
      });

      const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
        requestedModel: spec.requestedModel,
        contents: spec.contents,
        config: { systemInstruction: spec.systemInstruction },
      });
      recordUsage('documents', usedModel);
      const text = (response.text ?? '').trim();
      if (!text) throw new Error('Document Assistant returned an empty response.');
      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: text,
        meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
      };
    }

    case 'whatsapp_prepare_message': {
      const recipientRaw =
        typeof params.recipientPhoneOrName === 'string'
          ? params.recipientPhoneOrName.trim()
          : '';
      const rawMsg =
        typeof params.message === 'string' && params.message.trim()
          ? params.message.trim()
          : prevOut || 'Hello!';
      const resolvedMsg =
        rawMsg === '{{PREVIOUS_STEP_OUTPUT}}' && prevOut ? prevOut : rawMsg;

      // Normalize digits for wa.me deep link if a phone number is provided
      const digitsOnly = recipientRaw.replace(/[^\d]/g, '');
      const encodedText = encodeURIComponent(resolvedMsg.slice(0, 2000));
      const deepLinkUrl =
        digitsOnly.length >= 7
          ? `https://wa.me/${digitsOnly}?text=${encodedText}`
          : `https://wa.me/?text=${encodedText}`;

      recordUsage('whatsapp', 'approved-deeplink');
      const md = [
        `### WhatsApp Action Approved & Ready`,
        `- **Target Application:** WhatsApp (Official Device Deep Link)`,
        `- **Recipient:** ${recipientRaw || 'Select contact in WhatsApp'}`,
        `- **Approved Message Content:**`,
        `> ${resolvedMsg.split('\n').join('\n> ')}`,
        ``,
        `[Open WhatsApp with Pre-Filled Message](${deepLinkUrl})`,
        ``,
        `*Security Note:* Personal WhatsApp accounts do not permit silent background sending without user interaction in the WhatsApp client. Click the link above to complete sending in WhatsApp.`,
      ].join('\n');

      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: md,
        externalAction: {
          type: 'whatsapp_deeplink',
          url: deepLinkUrl,
          label: 'Open in WhatsApp',
          recipient: recipientRaw || 'WhatsApp Contact',
        },
        meta: {
          model: 'whatsapp-deeplink-bridge',
          fallbackUsed: false,
          latencyMs: Date.now() - startedAt,
        },
      };
    }

    case 'android_device_action': {
      const actionType =
        typeof params.deviceActionType === 'string'
          ? params.deviceActionType.trim()
          : 'open_app';
      const target =
        typeof params.targetAppOrDestination === 'string'
          ? params.targetAppOrDestination.trim()
          : 'Device';
      const payload =
        typeof params.payloadText === 'string'
          ? injectPreviousOutput(params.payloadText.trim(), prevOut)
          : prevOut;

      let intentUrl = 'https://www.google.com';
      let label = `Launch ${target}`;

      switch (actionType) {
        case 'maps_navigate':
          intentUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            target
          )}`;
          label = `Open Google Maps (${target})`;
          break;
        case 'dial_phone': {
          const phone = target.replace(/[^\d+]/g, '');
          intentUrl = `tel:${phone || target}`;
          label = `Open Android Dialer (${phone || target})`;
          break;
        }
        case 'compose_sms': {
          const phone = target.replace(/[^\d+]/g, '');
          intentUrl = `sms:${phone}?body=${encodeURIComponent(payload.slice(0, 500))}`;
          label = `Open Android SMS Composer`;
          break;
        }
        case 'calendar_event':
          intentUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
            payload || target
          )}`;
          label = `Open Android / Google Calendar Event`;
          break;
        default: {
          const lower = target.toLowerCase();
          if (lower.includes('gmail') || lower.includes('mail')) {
            intentUrl = 'https://mail.google.com';
          } else if (lower.includes('whatsapp')) {
            intentUrl = 'https://wa.me/';
          } else if (lower.includes('map')) {
            intentUrl = 'https://maps.google.com';
          } else if (lower.includes('calendar')) {
            intentUrl = 'https://calendar.google.com';
          } else if (lower.includes('youtube')) {
            intentUrl = 'https://m.youtube.com';
          } else {
            intentUrl = `https://www.google.com/search?q=${encodeURIComponent(target)}`;
          }
          label = `Launch ${target} on Device`;
          break;
        }
      }

      recordUsage('android', 'approved-intent');
      const md = [
        `### Approved Android Device Intent Ready`,
        `- **Action Type:** \`${actionType}\``,
        `- **Target Application / Destination:** ${target}`,
        payload ? `- **Payload:** ${payload.slice(0, 300)}` : '',
        `- **Permission Model:** Standard Android/Web URI Intent (Never bypasses Android OS security permissions)`,
        ``,
        `[${label}](${intentUrl})`,
      ]
        .filter(Boolean)
        .join('\n');

      return {
        toolId: typedToolId,
        toolName: entry.name,
        outputMarkdown: md,
        externalAction: {
          type: 'android_intent',
          url: intentUrl,
          label,
          recipient: target,
        },
        meta: {
          model: 'android-intent-bridge',
          fallbackUsed: false,
          latencyMs: Date.now() - startedAt,
        },
      };
    }

    case 'gmail_search_read':
    case 'gmail_create_draft':
    case 'gmail_send_email':
    case 'gmail_organize_email': {
      // Gmail API execution uses the owner's client-side OAuth 2.0 Bearer token directly against gmail.googleapis.com
      throw new ValidationError(
        'Gmail actions require an active Google OAuth token from the authenticated browser session.',
        'Sign in with Google in the Integrations panel and approve the action.'
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 5. Final Agent Outcome Synthesizer
// ---------------------------------------------------------------------------
export async function synthesizeAgentRun(body: Record<string, unknown>): Promise<{
  summaryMarkdown: string;
  meta: {
    model: string;
    fallbackUsed: boolean;
    latencyMs: number;
  };
}> {
  const { goal, completedSteps, totalPlannedSteps, model } = body;
  if (typeof goal !== 'string' || !goal.trim()) {
    throw new ValidationError('Goal is required for synthesis.');
  }
  if (!Array.isArray(completedSteps) || completedSteps.length === 0) {
    throw new ValidationError('Cannot synthesize completion because no steps succeeded.');
  }

  const requestedModel = sanitizeRequestedModel(model);
  const startedAt = Date.now();

  const stepDigests = completedSteps
    .slice(0, MAX_AGENT_STEPS)
    .map((s: unknown, idx: number) => {
      const step = s as { title?: unknown; toolName?: unknown; output?: unknown };
      return `Step ${idx + 1} (${String(step.toolName ?? 'Tool')} — ${String(
        step.title ?? ''
      )}):\n${String(step.output ?? '').slice(0, 4500)}`;
    })
    .join('\n\n---\n\n');

  const partialNotice =
    typeof totalPlannedSteps === 'number' && completedSteps.length < totalPlannedSteps
      ? `IMPORTANT: Only ${completedSteps.length} of ${totalPlannedSteps} planned steps completed. Clearly state which steps finished and do NOT claim the unexecuted steps were completed.`
      : `All ${completedSteps.length} planned steps completed successfully.`;

  const prompt = [
    `Provide a concise executive synthesis of the completed Prompt1.0 Master Orchestrator run for the owner's command: "${goal.trim()}".`,
    partialNotice,
    `Completed Step Outputs:\n${stepDigests}`,
    `Keep the synthesis concise, actionable, and honest about the actual execution results.`,
  ].join('\n\n');

  const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
    requestedModel,
    contents: prompt,
    config: {
      systemInstruction:
        'You are the Prompt1.0 Master Orchestrator Synthesizer. Summarize only the work that actually succeeded across the executed steps. Never claim unexecuted or rejected actions were completed.',
    },
  });

  recordUsage('agent', usedModel);

  return {
    summaryMarkdown: (response.text ?? '').trim(),
    meta: {
      model: usedModel,
      fallbackUsed,
      latencyMs: Date.now() - startedAt,
    },
  };
}
