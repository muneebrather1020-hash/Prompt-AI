import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  ExternalLink,
  Loader2,
  LogOut,
  Mail,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AgentActivityLogItem,
  AgentMemoryItem,
  AgentStep,
  AgentSuggestedMemory,
  AgentToolId,
  AgentToolRegistryInfo,
  ApprovalRequestItem,
  MultiDeviceSyncSnapshot,
  UserSettings,
  ViewId,
} from '../../types';
import { aiService } from '../../lib/aiService';
import { ApiError } from '../../lib/api';
import {
  createMemoryItem,
  loadAgentMemories,
  saveAgentMemories,
  validateMemorySafety,
} from '../../lib/agentMemory';
import {
  getAccessToken,
  googleSignIn,
  initAuth,
  logoutGoogle,
} from '../../lib/googleAuth';
import {
  createGmailDraft,
  organizeGmailMessages,
  searchAndReadGmail,
  sendGmailEmail,
} from '../../lib/gmailClient';
import { createId, formatRelativeTime } from '../../lib/tools';
import { ErrorBanner } from '../ErrorBanner';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { ToolIcon } from '../ToolIcon';

interface AgentModeViewProps {
  settings: UserSettings;
  onNavigate: (view: ViewId) => void;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged?: () => void;
}

const CONNECTED_TOOLS: AgentToolRegistryInfo[] = [
  {
    id: 'gmail_search_read',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Search & Read',
    description: 'Search and read real emails in your connected Gmail inbox via OAuth 2.0.',
    capabilities: ['Inbox search', 'Read threads'],
  },
  {
    id: 'gmail_create_draft',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Create Draft',
    description: 'Save AI-prepared drafts directly to your connected Gmail Drafts folder.',
    capabilities: ['Gmail Drafts API', 'Approval-gated'],
    alwaysRequiresApproval: true,
  },
  {
    id: 'gmail_send_email',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Send Email',
    description: 'Send emails from your connected Gmail account only after explicit owner approval.',
    capabilities: ['Gmail Send API', 'Mandatory approval'],
    alwaysRequiresApproval: true,
  },
  {
    id: 'gmail_organize_email',
    viewId: 'agent',
    category: 'gmail',
    targetApp: 'Gmail',
    name: 'Gmail: Organize Emails',
    description: 'Archive, mark read, star, or trash matching Gmail messages after approval.',
    capabilities: ['Archive / Read / Star', 'Trash with approval'],
    alwaysRequiresApproval: true,
  },
  {
    id: 'whatsapp_prepare_message',
    viewId: 'agent',
    category: 'whatsapp',
    targetApp: 'WhatsApp',
    name: 'WhatsApp: Message & Deep Link',
    description: 'Prepare WhatsApp messages and launch official wa.me deep link after approval.',
    capabilities: ['Official wa.me deep link', 'Approval-gated'],
    alwaysRequiresApproval: true,
  },
  {
    id: 'android_device_action',
    viewId: 'agent',
    category: 'android',
    targetApp: 'Android Device',
    name: 'Android Device Action',
    description: 'Launch permitted Android/device intents (Maps, Dialer, SMS, Calendar) after approval.',
    capabilities: ['Permitted OS intents', 'Respects Android security'],
    alwaysRequiresApproval: true,
  },
  {
    id: 'ai_chat',
    viewId: 'chat',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Chat',
    description: 'General reasoning, synthesis, brainstorming, and decision matrices.',
    capabilities: ['Multi-turn reasoning', 'Synthesis'],
  },
  {
    id: 'ai_writer',
    viewId: 'writer',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Writer',
    description: 'Draft articles, compose emails, rewrite paragraphs, and summarize text.',
    capabilities: ['Articles', 'Email drafts', 'Rewriter', 'Summarizer'],
  },
  {
    id: 'study_assistant',
    viewId: 'study',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'Study Assistant',
    description: 'Explain academic concepts, generate study notes, and build practice quizzes.',
    capabilities: ['Explanations', 'Study notes', 'Practice quizzes'],
  },
  {
    id: 'ai_translator',
    viewId: 'translator',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Translator',
    description: 'Translate content across languages with cultural and nuance notes.',
    capabilities: ['Multi-language', 'Nuance notes'],
  },
  {
    id: 'prompt_generator',
    viewId: 'prompts',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'Prompt Generator',
    description: 'Engineer 3 reusable, structured AI prompts for any workflow.',
    capabilities: ['3 prompt strategies', 'Usage tips'],
  },
  {
    id: 'coding_assistant',
    viewId: 'coding',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'AI Coding Assistant',
    description: 'Explain code, debug errors, and generate commented code examples.',
    capabilities: ['Explain', 'Debug', 'Code examples'],
  },
  {
    id: 'document_assistant',
    viewId: 'documents',
    category: 'internal',
    targetApp: 'Prompt1.0 Workspace',
    name: 'Document Assistant',
    description: 'Analyze provided document text and answer grounded questions.',
    capabilities: ['Grounded Q&A', 'Clause extraction'],
  },
];

const STARTER_AGENT_TASKS = [
  {
    label: 'Gmail: Search Unread & Summarize',
    goal: 'Search my connected Gmail inbox for recent unread emails ("in:inbox is:unread") and summarize the key action items using AI Writer.',
  },
  {
    label: 'Gmail: Draft & Send Approval Workflow',
    goal: 'Draft a concise Q4 project kickoff update email with AI Writer, then prepare to send it via Gmail to team@example.com with subject "Q4 Project Kickoff Summary".',
  },
  {
    label: 'WhatsApp: Translate & Message Approval',
    goal: 'Write a friendly 2-sentence meeting reminder for tomorrow at 10:00 AM, translate it into Spanish, and prepare a WhatsApp message to +15550192834.',
  },
  {
    label: 'Android: Navigate & Calendar Intent',
    goal: 'Prepare an Android device action to open Google Maps navigation to "Moscone Center San Francisco" and draft a 3-bullet conference preparation checklist.',
  },
];

function GoogleSignInButton({
  onClick,
  loading,
  label = 'Sign in with Google',
}: {
  onClick: () => void;
  loading: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="gsi-material-button inline-flex min-h-[40px] items-center gap-2.5 rounded-lg border border-slate-700 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 shadow-xs transition-colors hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0"
    >
      <div className="gsi-material-button-icon h-4 w-4 shrink-0">
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          className="block h-4 w-4"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      </div>
      <span className="gsi-material-button-contents">
        {loading ? 'Connecting Gmail...' : label}
      </span>
    </button>
  );
}

export function AgentModeView({
  settings,
  onNavigate,
  onLogActivity,
  onUsageChanged,
}: AgentModeViewProps) {
  // Google Workspace OAuth State (strictly in-memory access token)
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [hasGmailToken, setHasGmailToken] = useState<boolean>(() => Boolean(getAccessToken()));
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Multi-device sync state
  const [syncSnapshot, setSyncSnapshot] = useState<MultiDeviceSyncSnapshot | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  // Task Orchestrator state
  const [activeTaskId, setActiveTaskId] = useState<string>(() => createId());
  const [goalInput, setGoalInput] = useState('');
  const [activeGoal, setActiveGoal] = useState('');
  const [goalSummary, setGoalSummary] = useState('');
  const [decisionExplanation, setDecisionExplanation] = useState('');
  const [limitations, setLimitations] = useState<string[]>([]);
  const [safetyStatus, setSafetyStatus] = useState<
    'safe' | 'requires_approval' | 'blocked_payment'
  >('safe');
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);

  const [steps, setSteps] = useState<AgentStep[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequestItem[]>([]);
  const [expandedStepIds, setExpandedStepIds] = useState<Record<string, boolean>>({});
  const [finalSynthesis, setFinalSynthesis] = useState<string>('');
  const [runStatus, setRunStatus] = useState<
    | 'idle'
    | 'planning'
    | 'awaiting_approval'
    | 'running'
    | 'completed'
    | 'partial'
    | 'cancelled'
    | 'failed'
  >('idle');

  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
  } | null>(null);

  const [activityLog, setActivityLog] = useState<AgentActivityLogItem[]>([]);
  const [sessionHistory, setSessionHistory] = useState<Array<{ goal: string; summary: string }>>(
    []
  );
  const [toolInvocationCounts, setToolInvocationCounts] = useState<Record<string, number>>({});

  // Agent Memory State (browser localStorage, isolated from chat history)
  const [memories, setMemories] = useState<AgentMemoryItem[]>(() => loadAgentMemories());
  const [suggestedMemories, setSuggestedMemories] = useState<AgentSuggestedMemory[]>([]);
  const [newMemCategory, setNewMemCategory] =
    useState<AgentMemoryItem['category']>('preference');
  const [newMemKey, setNewMemKey] = useState('');
  const [newMemValue, setNewMemValue] = useState('');
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [editingMemoryId, setEditingMemoryId] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState('');
  const [editingValue, setEditingValue] = useState('');
  const [confirmClearMemories, setConfirmClearMemories] = useState(false);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cancelRequestedRef = useRef(false);
  const broadcastRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    saveAgentMemories(memories);
  }, [memories]);

  const appendLog = useCallback(
    (level: AgentActivityLogItem['level'], message: string, toolName?: string) => {
      setActivityLog((prev) =>
        [
          {
            id: createId(),
            timestamp: Date.now(),
            level,
            message,
            toolName,
          },
          ...prev,
        ].slice(0, 50)
      );
    },
    []
  );

  // Initialize Firebase Google OAuth listener
  useEffect(() => {
    const unsub = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setHasGmailToken(Boolean(token));
      },
      (user) => {
        setGoogleUser(user);
        setHasGmailToken(false);
      }
    );
    return () => unsub();
  }, []);

  // Multi-Device Sync: Load initial snapshot & subscribe to BroadcastChannel + periodic refresh
  const pullRemoteSync = useCallback(
    async (silent = true) => {
      if (!silent) setIsSyncing(true);
      try {
        const snap = await aiService.fetchAgentSync();
        setSyncSnapshot(snap);
        setLastSyncedAt(snap.updatedAt);

        // Hydrate local task/approvals if local workspace is idle or remote has newer state
        setApprovals((prev) => {
          if (snap.approvals.length > 0 && prev.length === 0) {
            return snap.approvals;
          }
          return prev;
        });

        if (snap.activeTask && steps.length === 0 && runStatus === 'idle') {
          setActiveTaskId(snap.activeTask.taskId);
          setActiveGoal(snap.activeTask.goal);
          setGoalSummary(snap.activeTask.goalSummary);
          setDecisionExplanation(snap.activeTask.decisionExplanation);
          setLimitations(snap.activeTask.limitations);
          setRunStatus(snap.activeTask.runStatus);
          setSteps(snap.activeTask.steps);
          setFinalSynthesis(snap.activeTask.finalSynthesis);
        }
      } catch {
        // Ignore transient sync poll errors
      } finally {
        if (!silent) setIsSyncing(false);
      }
    },
    [runStatus, steps.length]
  );

  const pushStateToMultiDeviceSync = useCallback(
    async (
      nextSteps: AgentStep[],
      nextApprovals: ApprovalRequestItem[],
      nextStatus: typeof runStatus,
      nextGoal: string,
      nextSummary: string,
      nextExplanation: string,
      nextLimitations: string[],
      nextSynthesis: string
    ) => {
      try {
        const snap = await aiService.pushAgentSync({
          activeTask: nextGoal
            ? {
                taskId: activeTaskId,
                goal: nextGoal,
                goalSummary: nextSummary,
                decisionExplanation: nextExplanation,
                limitations: nextLimitations,
                runStatus: nextStatus,
                steps: nextSteps,
                finalSynthesis: nextSynthesis,
                updatedAt: Date.now(),
              }
            : null,
          approvals: nextApprovals,
        });
        setSyncSnapshot(snap);
        setLastSyncedAt(snap.updatedAt);
        broadcastRef.current?.postMessage({ type: 'SYNC_UPDATED', updatedAt: snap.updatedAt });
      } catch {
        // Ignore transient sync error
      }
    },
    [activeTaskId]
  );

  useEffect(() => {
    pullRemoteSync(true);
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('prompt1_agent_sync_v1');
      channel.onmessage = () => {
        pullRemoteSync(true);
      };
      broadcastRef.current = channel;
      return () => channel.close();
    }
  }, [pullRemoteSync]);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    setError(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setGoogleUser(result.user);
        setHasGmailToken(Boolean(result.accessToken));
        appendLog(
          'success',
          `Connected Gmail account (${result.user.email || 'Authorized Owner'}) via OAuth 2.0.`,
          'Gmail'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.';
      setError({
        message: `Gmail OAuth Sign-In failed: ${msg}`,
        hint: 'Allow the Google Sign-In popup to connect your Gmail account.',
      });
      appendLog('error', `Gmail OAuth Sign-In failed: ${msg}`, 'Gmail');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await logoutGoogle();
    setGoogleUser(null);
    setHasGmailToken(false);
    appendLog('info', 'Disconnected Gmail session and cleared in-memory OAuth token.', 'Gmail');
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  // ---------------------------------------------------------------------------
  // Memory Management Handlers
  // ---------------------------------------------------------------------------
  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    setMemoryError(null);
    const check = validateMemorySafety(newMemKey, newMemValue);
    if (!check.valid) {
      setMemoryError(check.reason);
      return;
    }
    const item = createMemoryItem({
      category: newMemCategory,
      key: newMemKey,
      value: newMemValue,
    });
    setMemories((prev) => [item, ...prev]);
    setNewMemKey('');
    setNewMemValue('');
    appendLog('info', `Saved approved memory: "${item.key}"`);
  };

  const handleApproveSuggestedMemory = (suggestion: AgentSuggestedMemory) => {
    const check = validateMemorySafety(suggestion.key, suggestion.value);
    if (!check.valid) {
      setMemoryError(check.reason);
      return;
    }
    const item = createMemoryItem({
      category: suggestion.category,
      key: suggestion.key,
      value: suggestion.value,
    });
    setMemories((prev) => [item, ...prev]);
    setSuggestedMemories((prev) =>
      prev.filter((s) => !(s.key === suggestion.key && s.value === suggestion.value))
    );
    appendLog('info', `Approved & saved suggested memory: "${item.key}"`);
  };

  const handleStartEditMemory = (mem: AgentMemoryItem) => {
    setEditingMemoryId(mem.id);
    setEditingKey(mem.key);
    setEditingValue(mem.value);
    setMemoryError(null);
  };

  const handleSaveEditMemory = (id: string) => {
    const check = validateMemorySafety(editingKey, editingValue);
    if (!check.valid) {
      setMemoryError(check.reason);
      return;
    }
    setMemories((prev) =>
      prev.map((m) =>
        m.id === id
          ? {
              ...m,
              key: editingKey.trim().slice(0, 80),
              value: editingValue.trim().slice(0, 300),
              updatedAt: Date.now(),
            }
          : m
      )
    );
    setEditingMemoryId(null);
    appendLog('info', `Updated saved memory "${editingKey.trim()}"`);
  };

  const handleDeleteMemory = (id: string, keyLabel: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    appendLog('info', `Deleted memory "${keyLabel}"`);
  };

  // ---------------------------------------------------------------------------
  // Client/Server Hybrid Step Execution Engine (handles Gmail OAuth + Server Tools)
  // ---------------------------------------------------------------------------
  const executeSingleToolStep = useCallback(
    async (
      step: AgentStep,
      prevOutput: string | undefined,
      signal: AbortSignal
    ): Promise<{
      outputMarkdown: string;
      externalAction?: AgentStep['externalAction'];
      meta?: AgentStep['meta'];
    }> => {
      const startedAt = Date.now();
      const resolveField = (val: unknown, fallback = ''): string => {
        const raw = typeof val === 'string' ? val.trim() : fallback;
        if (raw === '{{PREVIOUS_STEP_OUTPUT}}' && prevOutput) return prevOutput;
        if (raw.includes('{{PREVIOUS_STEP_OUTPUT}}') && prevOutput) {
          return raw.replace(/\{\{PREVIOUS_STEP_OUTPUT\}\}/g, prevOutput);
        }
        return raw || prevOutput || fallback;
      };

      // Client-side OAuth Gmail API tools
      if (step.toolId === 'gmail_search_read') {
        const query = resolveField(step.parameters.query, 'in:inbox');
        const maxResults = Number(step.parameters.maxResults) || 5;
        const res = await searchAndReadGmail({ query, maxResults });
        return {
          outputMarkdown: res.outputMarkdown,
          meta: { model: 'gmail-rest-api-v1', latencyMs: Date.now() - startedAt },
        };
      }

      if (step.toolId === 'gmail_create_draft') {
        const to = resolveField(step.parameters.to, googleUser?.email || '');
        const subject = resolveField(step.parameters.subject, 'Draft from Prompt1.0 Agent');
        const body = resolveField(step.parameters.body, '');
        const res = await createGmailDraft({ to, subject, body });
        return {
          outputMarkdown: res.outputMarkdown,
          meta: { model: 'gmail-rest-api-v1', latencyMs: Date.now() - startedAt },
        };
      }

      if (step.toolId === 'gmail_send_email') {
        const to = resolveField(step.parameters.to, '');
        const subject = resolveField(step.parameters.subject, 'Message from Prompt1.0 Agent');
        const body = resolveField(step.parameters.body, '');
        const res = await sendGmailEmail({ to, subject, body });
        return {
          outputMarkdown: res.outputMarkdown,
          meta: { model: 'gmail-rest-api-v1', latencyMs: Date.now() - startedAt },
        };
      }

      if (step.toolId === 'gmail_organize_email') {
        const query = resolveField(step.parameters.query, 'in:inbox');
        const rawAct = String(step.parameters.organizeAction ?? 'archive');
        const validAct = (
          ['archive', 'mark_read', 'star', 'trash'].includes(rawAct) ? rawAct : 'archive'
        ) as 'archive' | 'mark_read' | 'star' | 'trash';
        const res = await organizeGmailMessages({ query, organizeAction: validAct });
        return {
          outputMarkdown: res.outputMarkdown,
          meta: { model: 'gmail-rest-api-v1', latencyMs: Date.now() - startedAt },
        };
      }

      // Server-side tools (7 internal AI tools + WhatsApp deep-link prep + Android intent prep)
      const res = await aiService.agentExecuteStep(
        {
          stepId: step.id,
          toolId: step.toolId,
          parameters: step.parameters,
          previousStepOutput: prevOutput,
          memories,
          requiresApproval: step.requiresApproval,
          approved: Boolean(step.approved),
          model: settings.selectedModel,
        },
        signal
      );

      return {
        outputMarkdown: res.outputMarkdown,
        externalAction: res.externalAction,
        meta: res.meta,
      };
    },
    [googleUser?.email, memories, settings.selectedModel]
  );

  const runStepsFromIndex = useCallback(
    async (
      currentSteps: AgentStep[],
      currentApprovals: ApprovalRequestItem[],
      startIndex: number,
      goalForRun: string,
      summaryForRun: string,
      explanationForRun: string,
      limitationsForRun: string[]
    ) => {
      cancelRequestedRef.current = false;
      const controller = new AbortController();
      abortRef.current = controller;

      let workingSteps = [...currentSteps];
      let workingApprovals = [...currentApprovals];
      setRunStatus('running');
      setError(null);

      for (let i = startIndex; i < workingSteps.length; i++) {
        if (cancelRequestedRef.current) {
          workingSteps = workingSteps.map((s, idx) =>
            idx >= i && (s.status === 'pending' || s.status === 'running')
              ? { ...s, status: 'cancelled' }
              : s
          );
          setSteps(workingSteps);
          setRunStatus('cancelled');
          appendLog('warning', 'Task execution cancelled by owner.');
          await pushStateToMultiDeviceSync(
            workingSteps,
            workingApprovals,
            'cancelled',
            goalForRun,
            summaryForRun,
            explanationForRun,
            limitationsForRun,
            ''
          );
          return;
        }

        const step = workingSteps[i];
        const prevOutput =
          i > 0 && workingSteps[i - 1]?.status === 'completed'
            ? workingSteps[i - 1].outputMarkdown
            : undefined;

        // If this step requires owner approval and hasn't been approved yet, queue/update in Approval Center
        if (step.requiresApproval && !step.approved) {
          const existingAppIdx = workingApprovals.findIndex((a) => a.stepId === step.id);
          const resolvedContent =
            step.approvalDetails?.content === '{{PREVIOUS_STEP_OUTPUT}}' && prevOutput
              ? prevOutput
              : step.approvalDetails?.content?.includes('{{PREVIOUS_STEP_OUTPUT}}') && prevOutput
                ? step.approvalDetails.content.replace(/\{\{PREVIOUS_STEP_OUTPUT\}\}/g, prevOutput)
                : step.approvalDetails?.content ||
                  prevOutput ||
                  String(step.parameters.body ?? step.parameters.message ?? step.title);

          const approvalItem: ApprovalRequestItem = {
            id: existingAppIdx >= 0 ? workingApprovals[existingAppIdx].id : `appr-${step.id}-${Date.now()}`,
            createdAt: existingAppIdx >= 0 ? workingApprovals[existingAppIdx].createdAt : Date.now(),
            updatedAt: Date.now(),
            stepId: step.id,
            stepNumber: step.stepNumber,
            toolId: step.toolId,
            targetApp: step.approvalDetails?.targetApp || step.targetApp || 'Prompt1.0 Workspace',
            actionType: step.approvalDetails?.actionType || step.toolName,
            recipient:
              step.approvalDetails?.recipient ||
              String(
                step.parameters.to ??
                  step.parameters.recipientPhoneOrName ??
                  step.parameters.targetAppOrDestination ??
                  'Owner'
              ),
            subject:
              step.approvalDetails?.subject ||
              (typeof step.parameters.subject === 'string' ? step.parameters.subject : undefined),
            content: resolvedContent,
            parameters: step.parameters,
            status: 'pending',
            deviceOrigin: 'Web / Tablet Dashboard',
          };

          if (existingAppIdx >= 0) {
            workingApprovals[existingAppIdx] = approvalItem;
          } else {
            workingApprovals = [approvalItem, ...workingApprovals];
          }

          workingSteps[i] = { ...step, status: 'awaiting_approval' };
          setSteps([...workingSteps]);
          setApprovals([...workingApprovals]);
          setRunStatus('awaiting_approval');
          appendLog(
            'approval',
            `Approval Center Gate: Paused before Step ${step.stepNumber} (${step.toolName} on ${approvalItem.targetApp}). Review recipient & content to approve.`,
            step.toolName
          );
          await pushStateToMultiDeviceSync(
            workingSteps,
            workingApprovals,
            'awaiting_approval',
            goalForRun,
            summaryForRun,
            explanationForRun,
            limitationsForRun,
            ''
          );
          return;
        }

        workingSteps[i] = { ...step, status: 'running', errorMessage: undefined };
        setSteps([...workingSteps]);
        setExpandedStepIds((prev) => ({ ...prev, [step.id]: true }));
        appendLog(
          'tool',
          `Executing Step ${step.stepNumber} (${step.toolName}): ${step.title}`,
          step.toolName
        );

        try {
          const res = await executeSingleToolStep(workingSteps[i], prevOutput, controller.signal);

          workingSteps[i] = {
            ...workingSteps[i],
            status: 'completed',
            outputMarkdown: res.outputMarkdown,
            externalAction: res.externalAction,
            meta: res.meta,
          };

          // Mark corresponding Approval Center record as executed
          workingApprovals = workingApprovals.map((a) =>
            a.stepId === step.id
              ? {
                  ...a,
                  status: 'executed',
                  executionResult: `Succeeded via ${step.toolName} (${res.meta?.latencyMs ?? 0}ms)`,
                  updatedAt: Date.now(),
                }
              : a
          );

          setSteps([...workingSteps]);
          setApprovals([...workingApprovals]);
          setToolInvocationCounts((prev) => ({
            ...prev,
            [step.toolId]: (prev[step.toolId] || 0) + 1,
          }));
          onUsageChanged?.();
          appendLog(
            'success',
            `Step ${step.stepNumber} (${step.toolName}) succeeded.`,
            step.toolName
          );
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            workingSteps = workingSteps.map((s, idx) =>
              idx >= i && (s.status === 'running' || s.status === 'pending')
                ? { ...s, status: 'cancelled' }
                : s
            );
            setSteps([...workingSteps]);
            setRunStatus('cancelled');
            appendLog('warning', `Cancelled during Step ${step.stepNumber}.`, step.toolName);
            return;
          }

          const apiErr =
            err instanceof ApiError
              ? {
                  message: err.message,
                  hint: err.hint,
                  retryAfterSec: err.retryAfterSec,
                }
              : {
                  message: err instanceof Error ? err.message : 'Step execution failed.',
                  hint: step.toolId.startsWith('gmail_')
                    ? 'Make sure you have signed in with Google in the Gmail Integration card above.'
                    : 'Click "Retry Step" to run this step again.',
                };

          workingSteps[i] = {
            ...workingSteps[i],
            status: 'failed',
            errorMessage: apiErr.message,
          };
          workingApprovals = workingApprovals.map((a) =>
            a.stepId === step.id
              ? {
                  ...a,
                  status: 'failed',
                  executionResult: `Failed: ${apiErr.message}`,
                  updatedAt: Date.now(),
                }
              : a
          );

          setSteps([...workingSteps]);
          setApprovals([...workingApprovals]);
          setError(apiErr);
          setRunStatus('failed');
          onUsageChanged?.();
          appendLog('error', `Step ${step.stepNumber} failed: ${apiErr.message}`, step.toolName);
          await pushStateToMultiDeviceSync(
            workingSteps,
            workingApprovals,
            'failed',
            goalForRun,
            summaryForRun,
            explanationForRun,
            limitationsForRun,
            ''
          );
          return;
        }
      }

      const completedSteps = workingSteps.filter(
        (s) => s.status === 'completed' && s.outputMarkdown
      );
      if (completedSteps.length === 0) {
        setRunStatus('failed');
        return;
      }

      const finalStatus =
        completedSteps.length === workingSteps.length ? 'completed' : 'partial';
      setRunStatus(finalStatus);

      let synthesisText = '';
      if (completedSteps.length >= 2 && !cancelRequestedRef.current) {
        try {
          appendLog('info', 'Synthesizing final outcome across completed steps...');
          const synth = await aiService.agentSynthesize(
            {
              goal: goalForRun,
              completedSteps: completedSteps.map((s) => ({
                title: s.title,
                toolName: s.toolName,
                output: s.outputMarkdown || '',
              })),
              totalPlannedSteps: workingSteps.length,
              model: settings.selectedModel,
            },
            controller.signal
          );
          synthesisText = synth.summaryMarkdown;
          setFinalSynthesis(synthesisText);
          onUsageChanged?.();
          appendLog('success', 'Final executive synthesis ready.');
          setSessionHistory((prev) => [
            ...prev.slice(-5),
            {
              goal: goalForRun,
              summary: synthesisText.slice(0, 240),
            },
          ]);
        } catch {
          // Non-fatal
        }
      } else if (completedSteps.length === 1) {
        setSessionHistory((prev) => [
          ...prev.slice(-5),
          {
            goal: goalForRun,
            summary: (completedSteps[0].outputMarkdown ?? '').slice(0, 240),
          },
        ]);
      }

      await pushStateToMultiDeviceSync(
        workingSteps,
        workingApprovals,
        finalStatus,
        goalForRun,
        summaryForRun,
        explanationForRun,
        limitationsForRun,
        synthesisText
      );
    },
    [
      appendLog,
      executeSingleToolStep,
      onUsageChanged,
      pushStateToMultiDeviceSync,
      settings.selectedModel,
    ]
  );

  // ---------------------------------------------------------------------------
  // Plan & Execute Handler
  // ---------------------------------------------------------------------------
  const handleStartAgentRun = async (customGoal?: string) => {
    const cleanGoal = (customGoal ?? goalInput).trim();
    if (!cleanGoal) return;

    if (customGoal) setGoalInput(customGoal);
    const nextTaskId = createId();
    setActiveTaskId(nextTaskId);
    setActiveGoal(cleanGoal);
    setError(null);
    setFinalSynthesis('');
    setSteps([]);
    setSuggestedMemories([]);
    setRunStatus('planning');

    cancelRequestedRef.current = false;
    const controller = new AbortController();
    abortRef.current = controller;

    appendLog('info', `Master Orchestrator analyzing command: "${cleanGoal.slice(0, 90)}"`);

    try {
      const plan = await aiService.agentPlan(
        {
          goal: cleanGoal,
          memories,
          conversationHistory: sessionHistory,
          model: settings.selectedModel,
        },
        controller.signal
      );

      onUsageChanged?.();
      setGoalSummary(plan.goalSummary);
      setDecisionExplanation(plan.decisionExplanation);
      setLimitations(plan.limitations);
      setSafetyStatus(plan.safetyStatus);
      setSafetyMessage(plan.safetyMessage ?? null);
      setSuggestedMemories(plan.suggestedMemories ?? []);

      const hydratedSteps: AgentStep[] = plan.steps.map((s) => ({
        ...s,
        approved: false,
        status: s.requiresApproval ? 'awaiting_approval' : 'pending',
      }));

      setSteps(hydratedSteps);
      const initialExpanded: Record<string, boolean> = {};
      hydratedSteps.forEach((s) => {
        initialExpanded[s.id] = true;
      });
      setExpandedStepIds(initialExpanded);

      onLogActivity(
        `Master Orchestrator (${hydratedSteps.length} steps)`,
        `${plan.goalSummary} [${hydratedSteps.map((s) => s.toolName).join(' → ')}]`
      );

      appendLog(
        'info',
        `Planned ${hydratedSteps.length}-step workflow: ${hydratedSteps
          .map((s) => `${s.toolName} (${s.targetApp || 'Workspace'})`)
          .join(' → ')}`
      );

      if (plan.safetyStatus === 'blocked_payment') {
        setRunStatus('awaiting_approval');
        appendLog('warning', 'Payment/purchase guard triggered. Execution paused.');
        return;
      }

      await runStepsFromIndex(
        hydratedSteps,
        approvals,
        0,
        cleanGoal,
        plan.goalSummary,
        plan.decisionExplanation,
        plan.limitations
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setRunStatus('cancelled');
        appendLog('warning', 'Planning cancelled by owner.');
        return;
      }
      const apiErr =
        err instanceof ApiError
          ? {
              message: err.message,
              hint: err.hint,
              retryAfterSec: err.retryAfterSec,
            }
          : {
              message: err instanceof Error ? err.message : 'Failed to build orchestrator plan.',
              hint: 'Please try again.',
            };
      setError(apiErr);
      setRunStatus('failed');
      onUsageChanged?.();
      appendLog('error', `Planning failed: ${apiErr.message}`);
    }
  };

  const handleCancelRun = () => {
    cancelRequestedRef.current = true;
    abortRef.current?.abort();
    setSteps((prev) =>
      prev.map((s) =>
        s.status === 'running' || s.status === 'pending' || s.status === 'awaiting_approval'
          ? { ...s, status: 'cancelled' }
          : s
      )
    );
    setRunStatus('cancelled');
    appendLog('warning', 'Owner cancelled active automation workflow.');
  };

  // ---------------------------------------------------------------------------
  // Approval Center Handlers (Approve with Editable Recipient/Subject/Content, or Reject)
  // ---------------------------------------------------------------------------
  const handleUpdatePendingApprovalField = (
    approvalId: string,
    field: 'recipient' | 'subject' | 'content',
    value: string
  ) => {
    setApprovals((prev) =>
      prev.map((a) => (a.id === approvalId ? { ...a, [field]: value, updatedAt: Date.now() } : a))
    );
  };

  const handleApproveRequest = async (approval: ApprovalRequestItem) => {
    const stepIndex = steps.findIndex((s) => s.id === approval.stepId);
    if (stepIndex === -1) return;

    // Sync any owner edits to recipient/subject/content back into step parameters before executing
    const targetStep = steps[stepIndex];
    const updatedParams = { ...targetStep.parameters };
    if (targetStep.toolId === 'gmail_send_email' || targetStep.toolId === 'gmail_create_draft') {
      updatedParams.to = approval.recipient;
      if (approval.subject !== undefined) updatedParams.subject = approval.subject;
      updatedParams.body = approval.content;
    } else if (targetStep.toolId === 'whatsapp_prepare_message') {
      updatedParams.recipientPhoneOrName = approval.recipient;
      updatedParams.message = approval.content;
    } else if (targetStep.toolId === 'android_device_action') {
      updatedParams.targetAppOrDestination = approval.recipient;
      updatedParams.payloadText = approval.content;
    }

    const updatedSteps = steps.map((s, idx) =>
      idx === stepIndex
        ? {
            ...s,
            parameters: updatedParams,
            approved: true,
            status: 'pending' as const,
          }
        : s
    );

    const updatedApprovals = approvals.map((a) =>
      a.id === approval.id ? { ...a, status: 'approved' as const, updatedAt: Date.now() } : a
    );

    setSteps(updatedSteps);
    setApprovals(updatedApprovals);
    appendLog(
      'approval',
      `Owner approved ${approval.actionType} -> ${approval.recipient}. Executing step...`,
      targetStep.toolName
    );

    await runStepsFromIndex(
      updatedSteps,
      updatedApprovals,
      stepIndex,
      activeGoal,
      goalSummary,
      decisionExplanation,
      limitations
    );
  };

  const handleRejectRequest = async (approval: ApprovalRequestItem) => {
    const updatedApprovals = approvals.map((a) =>
      a.id === approval.id
        ? {
            ...a,
            status: 'rejected' as const,
            executionResult: 'Rejected by owner in Approval Center — action was not executed.',
            updatedAt: Date.now(),
          }
        : a
    );
    const updatedSteps = steps.map((s) =>
      s.id === approval.stepId
        ? {
            ...s,
            status: 'cancelled' as const,
            errorMessage: 'Rejected by owner in Approval Center.',
          }
        : s
    );

    setApprovals(updatedApprovals);
    setSteps(updatedSteps);
    setRunStatus('cancelled');
    appendLog(
      'warning',
      `Owner rejected ${approval.actionType} (${approval.targetApp}). Action aborted.`,
      approval.targetApp
    );

    await pushStateToMultiDeviceSync(
      updatedSteps,
      updatedApprovals,
      'cancelled',
      activeGoal,
      goalSummary,
      decisionExplanation,
      limitations,
      finalSynthesis
    );
  };

  const handleRetryStep = async (stepIndex: number) => {
    const updated = steps.map((s, idx) =>
      idx >= stepIndex
        ? {
            ...s,
            status: (s.requiresApproval && !s.approved
              ? 'awaiting_approval'
              : 'pending') as AgentStep['status'],
            errorMessage: undefined,
          }
        : s
    );
    setSteps(updated);
    appendLog('info', `Retrying from Step ${stepIndex + 1}...`);
    await runStepsFromIndex(
      updated,
      approvals,
      stepIndex,
      activeGoal,
      goalSummary,
      decisionExplanation,
      limitations
    );
  };

  const pendingApprovals = approvals.filter((a) => a.status === 'pending');
  const completedCount = steps.filter((s) => s.status === 'completed').length;
  const totalCount = steps.length;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const isBusy = runStatus === 'planning' || runStatus === 'running';

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Header & Multi-Device Sync Status */}
      <div className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-800/80 pb-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-2 text-xs font-medium text-violet-300">
            <Bot className="h-4 w-4" />
            <span>Prompt1.0 Personal AI Automation Agent · Master Orchestrator</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-semibold text-white">
            Agent Mode & Approval Center
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Control connected applications (Gmail OAuth, WhatsApp deep links, Android device intents) and internal AI tools with natural language commands. Every external message or mutating action pauses in the Approval Center for your explicit authorization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400 shrink-0">
          <button
            type="button"
            onClick={() => pullRemoteSync(false)}
            disabled={isSyncing}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0D1426] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-700 hover:text-white whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin text-violet-400' : ''}`} />
            <span>
              Multi-Device Sync
              {lastSyncedAt ? ` · ${formatRelativeTime(lastSyncedAt)}` : ''}
            </span>
          </button>
        </div>
      </div>

      {/* Connected Applications & Device Integrations Bar */}
      <section aria-label="Connected Applications" className="mb-6 grid gap-4 md:grid-cols-3">
        {/* 1. Gmail OAuth Integration Card */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0D1426] p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4 text-rose-400" />
                <h2 className="font-display text-sm font-semibold text-white">Gmail (OAuth 2.0)</h2>
              </div>
              <span
                className={`font-mono text-[11px] ${
                  hasGmailToken ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {hasGmailToken ? 'Connected' : 'Sign-In Required'}
              </span>
            </div>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {hasGmailToken && googleUser
                ? `Authenticated as ${googleUser.email || googleUser.displayName}. Search/read inbox, save drafts, organize labels, and send emails after Approval Center confirmation.`
                : 'Connect your Gmail account via least-privilege Google OAuth to search emails, create drafts, organize messages, and send approved emails.'}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
            {hasGmailToken ? (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    handleStartAgentRun(
                      'Search my connected Gmail inbox for recent unread messages ("in:inbox is:unread") and summarize them.'
                    )
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-violet-600/20 border border-violet-500/35 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-600/30 whitespace-nowrap"
                >
                  <span>Check Unread Inbox</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoogleLogout}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1.5 text-xs text-slate-400 hover:text-rose-300 whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Disconnect</span>
                </button>
              </>
            ) : (
              <GoogleSignInButton onClick={handleGoogleLogin} loading={isLoggingIn} />
            )}
          </div>
        </div>

        {/* 2. WhatsApp Integration Card */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0D1426] p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageCircle className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display text-sm font-semibold text-white">WhatsApp</h2>
              </div>
              <span className="font-mono text-[11px] text-emerald-400">
                {syncSnapshot?.integrations?.whatsapp?.businessApiConfigured
                  ? 'Business API + Deep Link'
                  : 'Deep-Link Ready'}
              </span>
            </div>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {syncSnapshot?.integrations?.whatsapp?.note ||
                'Prepares messages and opens official WhatsApp device deep links (wa.me) only after explicit owner approval. Never claims unrestricted read access to personal WhatsApp chats.'}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-[11px] text-slate-500">
            <span>Business Cloud API: Not configured</span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                handleStartAgentRun(
                  'Prepare a WhatsApp message to +15550192834 confirming our 3:00 PM design review today.'
                )
              }
              className="font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
            >
              Test Deep Link →
            </button>
          </div>
        </div>

        {/* 3. Android Device Control Card */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0D1426] p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-sky-400" />
                <h2 className="font-display text-sm font-semibold text-white">
                  Android Device Control
                </h2>
              </div>
              <span className="font-mono text-[11px] text-sky-300">Approved Intents</span>
            </div>

            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              {syncSnapshot?.integrations?.android?.note ||
                'Supports approved Android/Web OS intents (Google Maps navigation, Dialer, SMS composer, Calendar events, permitted app launch). Never bypasses Android permissions.'}
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-[11px] text-slate-500">
            <span>Native Companion APK: Not paired</span>
            <button
              type="button"
              disabled={isBusy}
              onClick={() =>
                handleStartAgentRun(
                  'Launch an Android device action to open Google Maps navigation to "Golden Gate Bridge" after my approval.'
                )
              }
              className="font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap"
            >
              Test Intent →
            </button>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 8 Columns: Command Input, Approval Center, Structured Plan & Execution Results */}
        <div className="space-y-6 lg:col-span-8">
          {/* Natural Language Command Input */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleStartAgentRun();
              }}
              className="space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="agent-goal-input"
                  className="text-xs font-medium text-slate-300"
                >
                  Natural Language Command for Master Orchestrator
                </label>
                {sessionHistory.length > 0 && (
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    Session context: {sessionHistory.length} prior run
                    {sessionHistory.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>

              <textarea
                id="agent-goal-input"
                rows={3}
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                disabled={isBusy}
                placeholder="e.g., Search my Gmail for unread messages about Q4, draft a concise reply in Spanish, and queue it in the Approval Center before sending..."
                className="w-full rounded-lg border border-slate-800 bg-[#080D1A] p-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none disabled:opacity-60"
              />

              {/* Quick Automation Starters */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">Quick commands:</span>
                {STARTER_AGENT_TASKS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleStartAgentRun(item.goal)}
                    className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-800 bg-[#080D1A] px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50 whitespace-nowrap"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3.5">
                <p className="text-xs text-slate-500">
                  Active model: {settings.selectedModel} · {memories.length} personal memor
                  {memories.length === 1 ? 'y' : 'ies'} · {pendingApprovals.length} pending approval
                  {pendingApprovals.length === 1 ? '' : 's'}
                </p>

                <div className="flex items-center gap-2.5">
                  {isBusy && (
                    <button
                      type="button"
                      onClick={handleCancelRun}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-900/40 whitespace-nowrap shrink-0"
                    >
                      <Square className="h-3.5 w-3.5" />
                      <span>Cancel Run</span>
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={isBusy || !goalInput.trim()}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {runStatus === 'planning' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Orchestrating Plan...</span>
                      </>
                    ) : runStatus === 'running' ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Executing Steps...</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        <span>Plan & Execute</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </section>

          {error && (
            <ErrorBanner
              message={error.message}
              hint={error.hint}
              retryAfterSec={error.retryAfterSec}
              onRetry={() => {
                const failedIdx = steps.findIndex((s) => s.status === 'failed');
                if (failedIdx >= 0) {
                  handleRetryStep(failedIdx);
                } else {
                  handleStartAgentRun();
                }
              }}
              onDismiss={() => setError(null)}
            />
          )}

          {/* Dedicated APPROVAL CENTER */}
          <section
            aria-label="Approval Center"
            className={`rounded-xl border p-5 transition-colors ${
              pendingApprovals.length > 0
                ? 'border-amber-500/50 bg-[#121626]'
                : 'border-slate-800/90 bg-[#0D1426]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3.5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck
                  className={`h-5 w-5 ${
                    pendingApprovals.length > 0 ? 'text-amber-400' : 'text-violet-400'
                  }`}
                />
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Approval Center
                  </h2>
                  <p className="text-xs text-slate-400">
                    Inspect target application, recipient, and exact message or action details before approving external execution.
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs text-slate-300 tabular-nums">
                {pendingApprovals.length} pending · {approvals.length} total recorded
              </span>
            </div>

            {approvals.length === 0 ? (
              <p className="mt-4 rounded-lg border border-slate-800/80 bg-[#080D1A] p-4 text-center text-xs text-slate-400">
                No approval requests queued yet. Whenever a command sends a Gmail message, modifies emails, prepares a WhatsApp message, or triggers an Android device action, it will pause here for your authorization.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {approvals.slice(0, 8).map((item) => {
                  const isPending = item.status === 'pending';
                  const needsGmailLogin =
                    isPending && item.targetApp === 'Gmail' && !hasGmailToken;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 text-xs ${
                        isPending
                          ? 'border-amber-500/45 bg-[#090E1C]'
                          : item.status === 'executed'
                            ? 'border-emerald-500/30 bg-[#080D1A]'
                            : item.status === 'rejected' || item.status === 'failed'
                              ? 'border-rose-500/30 bg-[#080D1A]'
                              : 'border-slate-800 bg-[#080D1A]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-white">
                            [{item.targetApp}]
                          </span>
                          <span className="font-medium text-violet-300">{item.actionType}</span>
                        </div>
                        <span
                          className={`font-mono uppercase text-[11px] ${
                            item.status === 'pending'
                              ? 'text-amber-300'
                              : item.status === 'executed'
                                ? 'text-emerald-400'
                                : item.status === 'rejected' || item.status === 'failed'
                                  ? 'text-rose-400'
                                  : 'text-slate-400'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>

                      {/* Editable Recipient / Subject / Content when pending */}
                      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] text-slate-400">
                            Recipient / Target
                          </label>
                          {isPending ? (
                            <input
                              type="text"
                              value={item.recipient}
                              onChange={(e) =>
                                handleUpdatePendingApprovalField(
                                  item.id,
                                  'recipient',
                                  e.target.value
                                )
                              }
                              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-700 bg-[#0D1426] px-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                            />
                          ) : (
                            <p className="mt-1 font-mono text-slate-200">{item.recipient}</p>
                          )}
                        </div>

                        {item.subject !== undefined && (
                          <div>
                            <label className="block text-[11px] text-slate-400">Subject</label>
                            {isPending ? (
                              <input
                                type="text"
                                value={item.subject}
                                onChange={(e) =>
                                  handleUpdatePendingApprovalField(
                                    item.id,
                                    'subject',
                                    e.target.value
                                  )
                                }
                                className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-700 bg-[#0D1426] px-2.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                              />
                            ) : (
                              <p className="mt-1 text-slate-200">{item.subject}</p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="mt-2.5">
                        <label className="block text-[11px] text-slate-400">
                          Message / Payload Content
                        </label>
                        {isPending ? (
                          <textarea
                            rows={3}
                            value={item.content}
                            onChange={(e) =>
                              handleUpdatePendingApprovalField(item.id, 'content', e.target.value)
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0D1426] p-2.5 text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
                          />
                        ) : (
                          <pre className="mt-1 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800/80 bg-[#0D1426] p-2.5 font-sans text-xs text-slate-300">
                            {item.content}
                          </pre>
                        )}
                      </div>

                      {item.executionResult && (
                        <p className="mt-2.5 rounded-lg border border-slate-800 bg-[#0D1426] px-3 py-2 font-mono text-[11px] text-slate-300">
                          Result: {item.executionResult}
                        </p>
                      )}

                      {isPending && (
                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3">
                          {needsGmailLogin ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-amber-300">
                                Sign in with Google first to authorize this Gmail action:
                              </span>
                              <GoogleSignInButton
                                onClick={handleGoogleLogin}
                                loading={isLoggingIn}
                              />
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              You can edit the recipient or message above before approving.
                            </span>
                          )}

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleRejectRequest(item)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/40 whitespace-nowrap"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>Reject</span>
                            </button>

                            <button
                              type="button"
                              disabled={needsGmailLogin}
                              onClick={() => handleApproveRequest(item)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Approve & Execute</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Suggested Memory Approval Prompt */}
          {suggestedMemories.length > 0 && (
            <section className="rounded-xl border border-violet-500/35 bg-violet-950/15 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-violet-200">
                  <Brain className="h-4 w-4 text-violet-400" />
                  <span>Agent Suggests Saving to Personal Memory</span>
                </div>
                <span className="text-[11px] text-slate-400">Requires your approval</span>
              </div>
              <div className="mt-3 space-y-2">
                {suggestedMemories.map((s) => (
                  <div
                    key={`${s.key}-${s.value}`}
                    className="flex flex-col justify-between gap-2 rounded-lg border border-slate-800 bg-[#080D1A] p-3 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white">
                        <span className="uppercase text-violet-300">[{s.category}]</span>{' '}
                        {s.key}: <span className="text-slate-300">{s.value}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{s.reason}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApproveSuggestedMemory(s)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-violet-600 px-3 py-1 text-xs font-medium text-white hover:bg-violet-500 whitespace-nowrap"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve & Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSuggestedMemories((prev) =>
                            prev.filter((item) => item.key !== s.key)
                          )
                        }
                        className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:text-white"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Task Plan & Execution Progress */}
          {steps.length > 0 && (
            <section className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0D1426] p-5">
              <div className="flex flex-col justify-between gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-medium text-violet-300">
                    Master Orchestrator Execution Plan
                  </p>
                  <h2 className="mt-0.5 font-display text-base font-semibold text-white">
                    {goalSummary || activeGoal}
                  </h2>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-xs text-slate-300 tabular-nums">
                    {completedCount}/{totalCount} steps completed ({progressPct}%)
                  </span>
                  {runStatus === 'cancelled' || runStatus === 'failed' ? (
                    <button
                      type="button"
                      onClick={() => {
                        const firstIncomplete = steps.findIndex(
                          (s) => s.status !== 'completed'
                        );
                        handleRetryStep(firstIncomplete >= 0 ? firstIncomplete : 0);
                      }}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Resume / Retry</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Visual Progress Bar */}
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#080D1A]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    runStatus === 'failed'
                      ? 'bg-rose-500'
                      : runStatus === 'cancelled'
                        ? 'bg-amber-500'
                        : runStatus === 'completed'
                          ? 'bg-emerald-500'
                          : 'bg-violet-500'
                  }`}
                  style={{ width: `${Math.max(progressPct, isBusy ? 12 : 0)}%` }}
                />
              </div>

              {/* Agent Brain Reasoning & Limitations */}
              <div className="grid gap-3 rounded-lg border border-slate-800/90 bg-[#080D1A] p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-slate-200">
                    Orchestrator Tool Selection Rationale
                  </p>
                  <p className="mt-1 leading-relaxed text-slate-400">
                    {decisionExplanation}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-200">
                    Security & Operational Boundaries
                  </p>
                  <ul className="mt-1 space-y-1 text-slate-400">
                    {limitations.map((lim, idx) => (
                      <li key={idx} className="leading-relaxed">
                        • {lim}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Step Cards */}
              <div className="space-y-3">
                {steps.map((step, idx) => {
                  const isExpanded = Boolean(expandedStepIds[step.id]);
                  const pendingApproval = approvals.find(
                    (a) => a.stepId === step.id && a.status === 'pending'
                  );

                  return (
                    <div
                      key={step.id}
                      className={`rounded-xl border transition-colors ${
                        step.status === 'running'
                          ? 'border-violet-500/50 bg-[#0A1122]'
                          : step.status === 'awaiting_approval'
                            ? 'border-amber-500/45 bg-amber-950/15'
                            : step.status === 'failed'
                              ? 'border-rose-500/45 bg-rose-950/15'
                              : step.status === 'completed'
                                ? 'border-slate-800 bg-[#080D1A]'
                                : 'border-slate-800/70 bg-[#080D1A]/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="mt-0.5 shrink-0">
                            {step.status === 'completed' && (
                              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                            )}
                            {step.status === 'running' && (
                              <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
                            )}
                            {step.status === 'awaiting_approval' && (
                              <ShieldAlert className="h-5 w-5 text-amber-400" />
                            )}
                            {step.status === 'failed' && (
                              <XCircle className="h-5 w-5 text-rose-400" />
                            )}
                            {(step.status === 'pending' || step.status === 'cancelled') && (
                              <Circle className="h-5 w-5 text-slate-600" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                              <span className="font-mono font-semibold text-slate-300 tabular-nums">
                                Step {step.stepNumber}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-violet-300">
                                <ToolIcon id={step.viewId} className="h-3.5 w-3.5" />
                                <span>{step.toolName}</span>
                              </span>
                              {step.targetApp && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-slate-300">{step.targetApp}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="font-mono uppercase text-[11px] text-slate-400">
                                {step.status.replace('_', ' ')}
                              </span>
                            </div>

                            <h3 className="mt-1 font-display text-sm font-semibold text-white">
                              {step.title}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-400">{step.rationale}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {step.status === 'awaiting_approval' && pendingApproval && (
                            <button
                              type="button"
                              disabled={
                                pendingApproval.targetApp === 'Gmail' && !hasGmailToken
                              }
                              onClick={() => handleApproveRequest(pendingApproval)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>Approve & Execute</span>
                            </button>
                          )}

                          {step.status === 'failed' && (
                            <button
                              type="button"
                              onClick={() => handleRetryStep(idx)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/50 whitespace-nowrap"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Retry Step</span>
                            </button>
                          )}

                          {step.externalAction && (
                            <a
                              href={step.externalAction.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
                            >
                              <span>{step.externalAction.label}</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}

                          {step.viewId !== 'agent' && (
                            <button
                              type="button"
                              onClick={() => onNavigate(step.viewId)}
                              title={`Open ${step.toolName}`}
                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:border-slate-700 hover:text-white whitespace-nowrap"
                            >
                              <span>Open Tool</span>
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </button>
                          )}

                          {(step.outputMarkdown || step.errorMessage) && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedStepIds((prev) => ({
                                  ...prev,
                                  [step.id]: !prev[step.id],
                                }))
                              }
                              aria-label="Toggle step output"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:text-white"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {step.status === 'failed' && step.errorMessage && (
                        <div className="border-t border-rose-500/30 bg-rose-950/20 px-4 py-3 text-xs text-rose-200">
                          Step failed: {step.errorMessage}
                        </div>
                      )}

                      {isExpanded && step.outputMarkdown && (
                        <div className="border-t border-slate-800/80 p-4">
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                              Verified output from {step.toolName}
                              {step.meta?.model ? ` · ${step.meta.model}` : ''}
                              {step.meta?.latencyMs ? ` · ${step.meta.latencyMs}ms` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyText(step.id, step.outputMarkdown!)}
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-slate-800 bg-[#0D1426] px-2.5 py-1 text-xs text-slate-300 hover:text-white whitespace-nowrap"
                            >
                              {copiedId === step.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Copy Output</span>
                                </>
                              )}
                            </button>
                          </div>
                          <div className="max-h-[420px] overflow-y-auto rounded-lg border border-slate-800/80 bg-[#0A101F] p-4">
                            <MarkdownRenderer content={step.outputMarkdown} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Executive Final Synthesis */}
          {finalSynthesis && (
            <section className="rounded-xl border border-emerald-500/35 bg-[#0D1426] p-5">
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <h2 className="font-display text-base font-semibold text-white">
                    Executive Outcome Synthesis
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText('final-synthesis', finalSynthesis)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:text-white whitespace-nowrap"
                >
                  {copiedId === 'final-synthesis' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Synthesis</span>
                    </>
                  )}
                </button>
              </div>
              <MarkdownRenderer content={finalSynthesis} />
            </section>
          )}
        </div>

        {/* Right 4 Columns: Personal Agent Memory, Connected Tool Registry, Activity Log */}
        <div className="space-y-6 lg:col-span-4">
          {/* 1. Agent Memory Manager */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-violet-400" />
                <h2 className="font-display text-base font-semibold text-white">
                  Agent Memory
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {memories.length} saved
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Store approved personal preferences in browser storage (kept separate from chat history). Passwords and API keys are strictly blocked.
            </p>

            <form onSubmit={handleAddMemory} className="mt-4 space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label="Memory category"
                  value={newMemCategory}
                  onChange={(e) =>
                    setNewMemCategory(e.target.value as AgentMemoryItem['category'])
                  }
                  className="min-h-[38px] rounded-lg border border-slate-800 bg-[#080D1A] px-2.5 text-xs text-slate-200 focus:border-violet-500 focus:outline-none"
                >
                  <option value="preference">Preference</option>
                  <option value="profile">Profile</option>
                  <option value="goal">Goal</option>
                  <option value="constraint">Constraint</option>
                </select>
                <input
                  type="text"
                  value={newMemKey}
                  onChange={(e) => setNewMemKey(e.target.value)}
                  placeholder="Label (e.g., Tone)"
                  aria-label="Memory label"
                  className="col-span-2 min-h-[38px] rounded-lg border border-slate-800 bg-[#080D1A] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newMemValue}
                  onChange={(e) => setNewMemValue(e.target.value)}
                  placeholder="Value (e.g., Prefer TypeScript & concise bullets)"
                  aria-label="Memory value"
                  className="min-h-[38px] flex-1 rounded-lg border border-slate-800 bg-[#080D1A] px-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </form>

            {memoryError && (
              <p className="mt-2 rounded-lg border border-rose-500/35 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
                {memoryError}
              </p>
            )}

            <div className="mt-4 max-h-60 space-y-2 overflow-y-auto">
              {memories.length === 0 ? (
                <p className="rounded-lg border border-slate-800/80 bg-[#080D1A] p-3 text-center text-xs text-slate-500">
                  No personal memories saved yet.
                </p>
              ) : (
                memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="rounded-lg border border-slate-800 bg-[#080D1A] p-3 text-xs"
                  >
                    {editingMemoryId === mem.id ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editingKey}
                          onChange={(e) => setEditingKey(e.target.value)}
                          className="min-h-[34px] w-full rounded border border-slate-700 bg-[#0D1426] px-2.5 text-xs text-white"
                        />
                        <input
                          type="text"
                          value={editingValue}
                          onChange={(e) => setEditingValue(e.target.value)}
                          className="min-h-[34px] w-full rounded border border-slate-700 bg-[#0D1426] px-2.5 text-xs text-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMemoryId(null)}
                            className="rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveEditMemory(mem.id)}
                            className="rounded bg-violet-600 px-2.5 py-1 text-[11px] font-medium text-white"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-200">
                            <span className="font-mono text-[10px] uppercase text-violet-300">
                              [{mem.category}]
                            </span>{' '}
                            {mem.key}
                          </p>
                          <p className="mt-0.5 break-words text-slate-400">{mem.value}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditMemory(mem)}
                            aria-label={`Edit memory ${mem.key}`}
                            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMemory(mem.id, mem.key)}
                            aria-label={`Delete memory ${mem.key}`}
                            className="rounded p-1 text-slate-400 hover:bg-rose-950/60 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {memories.length > 0 && (
              <div className="mt-3 border-t border-slate-800/80 pt-3">
                {confirmClearMemories ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-rose-300">Delete all {memories.length} memories?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMemories([]);
                          setConfirmClearMemories(false);
                          appendLog('warning', 'Cleared all saved Agent Memories.');
                        }}
                        className="rounded bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearMemories(false)}
                        className="rounded border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearMemories(true)}
                    className="text-xs font-medium text-slate-400 hover:text-rose-300"
                  >
                    Clear all memories...
                  </button>
                )}
              </div>
            )}
          </section>

          {/* 2. Connected Application & Internal Tool Registry */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-violet-400" />
                <h2 className="font-display text-base font-semibold text-white">
                  Orchestrator Tool Registry
                </h2>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {CONNECTED_TOOLS.length} tools
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Authorized application integrations & internal AI tools available via Gemini function calling:
            </p>

            <ul className="mt-3.5 max-h-72 divide-y divide-slate-800/80 overflow-y-auto text-xs">
              {CONNECTED_TOOLS.map((tool) => {
                const count = toolInvocationCounts[tool.id] || 0;
                return (
                  <li
                    key={tool.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5 text-left text-slate-200">
                      <ToolIcon id={tool.viewId} className="h-4 w-4 shrink-0 text-violet-400" />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{tool.name}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {tool.targetApp} · {tool.capabilities.join(' · ')}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                      {count} run{count === 1 ? '' : 's'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* 3. Agent Activity Log */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-white">
                Agent Activity Log
              </h2>
              {activityLog.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActivityLog([])}
                  className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white"
                >
                  <X className="h-3 w-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {activityLog.length === 0 ? (
              <p className="mt-3 rounded-lg border border-slate-800/80 bg-[#080D1A] p-3 text-center text-xs text-slate-500">
                Orchestrator decisions, OAuth events, Approval Center checkpoints, and execution results stream here.
              </p>
            ) : (
              <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto font-mono text-[11px]">
                {activityLog.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-slate-800/80 bg-[#080D1A] px-3 py-2 text-slate-300"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span
                        className={
                          entry.level === 'error'
                            ? 'text-rose-400 uppercase'
                            : entry.level === 'warning' || entry.level === 'approval'
                              ? 'text-amber-400 uppercase'
                              : entry.level === 'success'
                                ? 'text-emerald-400 uppercase'
                                : 'text-violet-300 uppercase'
                        }
                      >
                        {entry.level}
                        {entry.toolName ? ` · ${entry.toolName}` : ''}
                      </span>
                      <span className="tabular-nums">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="mt-1 font-sans text-xs leading-snug text-slate-200">
                      {entry.message}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
