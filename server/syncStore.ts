export interface SyncedApprovalItem {
  id: string;
  createdAt: number;
  updatedAt: number;
  stepId: string;
  stepNumber: number;
  toolId: string;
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

export interface SyncedAgentTaskState {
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
  steps: unknown[];
  finalSynthesis: string;
  updatedAt: number;
}

export interface MultiDeviceSyncSnapshot {
  version: number;
  updatedAt: number;
  activeTask: SyncedAgentTaskState | null;
  approvals: SyncedApprovalItem[];
  integrations: {
    gmail: {
      oauthConfigured: true;
      scopes: string[];
      mode: 'client-oauth-bearer';
    };
    whatsapp: {
      deepLinkAvailable: true;
      businessApiConfigured: boolean;
      mode: 'deep-link' | 'business-cloud-api';
      note: string;
    };
    android: {
      webIntentsAvailable: true;
      companionConnected: boolean;
      note: string;
    };
  };
}

export const GMAIL_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.modify',
];

let syncState: {
  version: number;
  updatedAt: number;
  activeTask: SyncedAgentTaskState | null;
  approvals: SyncedApprovalItem[];
} = {
  version: 1,
  updatedAt: Date.now(),
  activeTask: null,
  approvals: [],
};

export function getMultiDeviceSyncSnapshot(): MultiDeviceSyncSnapshot {
  const waBusinessConfigured = Boolean(
    process.env.WHATSAPP_BUSINESS_TOKEN?.trim() &&
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
  );

  return {
    version: syncState.version,
    updatedAt: syncState.updatedAt,
    activeTask: syncState.activeTask,
    approvals: syncState.approvals.slice(0, 30),
    integrations: {
      gmail: {
        oauthConfigured: true,
        scopes: GMAIL_OAUTH_SCOPES,
        mode: 'client-oauth-bearer',
      },
      whatsapp: {
        deepLinkAvailable: true,
        businessApiConfigured: waBusinessConfigured,
        mode: waBusinessConfigured ? 'business-cloud-api' : 'deep-link',
        note: waBusinessConfigured
          ? 'WhatsApp Business Cloud API is configured. Outbound messages still require explicit owner approval.'
          : 'Official WhatsApp device deep-link mode active (wa.me). Personal WhatsApp message history cannot be read silently; outbound messages open in WhatsApp only after owner approval.',
      },
      android: {
        webIntentsAvailable: true,
        companionConnected: false,
        note: 'Standard Android/Web device intents (Dialer, SMS composer, Google Maps navigation, Calendar event template) are supported after owner approval. Background native device control requires an installed Android companion APK and never bypasses Android OS permissions.',
      },
    },
  };
}

export function updateMultiDeviceSyncState(payload: {
  activeTask?: SyncedAgentTaskState | null;
  approvals?: SyncedApprovalItem[];
}): MultiDeviceSyncSnapshot {
  if (payload.activeTask !== undefined) {
    syncState.activeTask = payload.activeTask;
  }
  if (Array.isArray(payload.approvals)) {
    syncState.approvals = payload.approvals.slice(0, 30);
  }
  syncState.version += 1;
  syncState.updatedAt = Date.now();
  return getMultiDeviceSyncSnapshot();
}

export function upsertApprovalDecision(
  approvalId: string,
  update: Partial<Pick<SyncedApprovalItem, 'status' | 'executionResult' | 'content' | 'recipient' | 'subject'>>
): SyncedApprovalItem | null {
  const idx = syncState.approvals.findIndex((a) => a.id === approvalId);
  if (idx === -1) return null;

  const current = syncState.approvals[idx];
  const updated: SyncedApprovalItem = {
    ...current,
    ...update,
    updatedAt: Date.now(),
  };
  syncState.approvals[idx] = updated;
  syncState.version += 1;
  syncState.updatedAt = Date.now();
  return updated;
}
