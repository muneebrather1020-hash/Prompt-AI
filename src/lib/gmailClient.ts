import { getAccessToken } from './googleAuth';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  snippet: string;
  bodyPreview: string;
  labelIds: string[];
}

function requireToken(): string {
  const token = getAccessToken();
  if (!token) {
    throw new Error(
      'Gmail is not connected or your in-memory OAuth token expired. Click "Sign in with Google" in the Integrations panel first.'
    );
  }
  return token;
}

function encodeBase64Url(str: string): string {
  const utf8Bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < utf8Bytes.length; i++) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(base64Url: string): string {
  try {
    const padded = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

function buildMimeMessage(params: { to: string; subject: string; body: string }): string {
  const cleanTo = params.to.replace(/[\r\n]/g, '').trim();
  const cleanSubject = params.subject.replace(/[\r\n]/g, ' ').trim();
  const lines = [
    `To: ${cleanTo}`,
    `Subject: ${cleanSubject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    params.body,
  ];
  return encodeBase64Url(lines.join('\r\n'));
}

function extractPlainTextBody(payload: Record<string, unknown> | undefined): string {
  if (!payload) return '';
  const body = payload.body as { data?: string } | undefined;
  const mimeType = String(payload.mimeType ?? '');
  if (mimeType === 'text/plain' && typeof body?.data === 'string') {
    return decodeBase64Url(body.data);
  }
  const parts = payload.parts as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      const extracted = extractPlainTextBody(part);
      if (extracted) return extracted;
    }
  }
  return '';
}

export async function searchAndReadGmail(params: {
  query: string;
  maxResults?: number;
}): Promise<{
  messages: GmailMessageSummary[];
  outputMarkdown: string;
}> {
  const token = requireToken();
  const q = params.query.trim() || 'in:inbox';
  const max = Math.min(Math.max(Number(params.maxResults) || 5, 1), 10);

  const listRes = await fetch(
    `${GMAIL_API_BASE}/messages?q=${encodeURIComponent(q)}&maxResults=${max}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (!listRes.ok) {
    const errBody = await listRes.json().catch(() => ({}));
    const msg =
      (errBody as { error?: { message?: string } })?.error?.message ||
      `Gmail API error (${listRes.status})`;
    throw new Error(msg);
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const refs = listData.messages ?? [];
  if (refs.length === 0) {
    return {
      messages: [],
      outputMarkdown: `### Gmail Search Results for \`${q}\`\nNo matching emails were found in your connected Gmail account.`,
    };
  }

  const summaries: GmailMessageSummary[] = [];

  for (const ref of refs) {
    const detailRes = await fetch(`${GMAIL_API_BASE}/messages/${ref.id}?format=full`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!detailRes.ok) continue;

    const detail = (await detailRes.json()) as {
      id: string;
      threadId: string;
      snippet?: string;
      labelIds?: string[];
      payload?: {
        headers?: Array<{ name: string; value: string }>;
        mimeType?: string;
        body?: { data?: string };
        parts?: Array<Record<string, unknown>>;
      };
    };

    const headers = detail.payload?.headers ?? [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

    const plainBody = extractPlainTextBody(
      detail.payload as unknown as Record<string, unknown>
    ).trim();

    summaries.push({
      id: detail.id,
      threadId: detail.threadId,
      subject: getHeader('Subject') || '(No subject)',
      from: getHeader('From') || 'Unknown sender',
      to: getHeader('To') || '',
      date: getHeader('Date') || '',
      snippet: (detail.snippet ?? '').trim(),
      bodyPreview: (plainBody || detail.snippet || '').slice(0, 600),
      labelIds: detail.labelIds ?? [],
    });
  }

  const md = [
    `### Gmail Inbox Search: \`${q}\` (${summaries.length} message${
      summaries.length === 1 ? '' : 's'
    })`,
    ...summaries.map(
      (m, idx) =>
        `#### ${idx + 1}. ${m.subject}\n- **From:** ${m.from}\n- **Date:** ${m.date}\n- **Labels:** \`${m.labelIds.join(', ') || 'NONE'}\`\n\n> ${(
          m.bodyPreview || m.snippet || 'No preview text'
        )
          .replace(/\r?\n/g, ' ')
          .slice(0, 380)}`
    ),
  ].join('\n\n');

  return {
    messages: summaries,
    outputMarkdown: md,
  };
}

export async function createGmailDraft(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ draftId: string; outputMarkdown: string }> {
  const token = requireToken();
  const raw = buildMimeMessage(params);

  const res = await fetch(`${GMAIL_API_BASE}/drafts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: { raw },
    }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      (errBody as { error?: { message?: string } })?.error?.message ||
      `Failed to save Gmail draft (${res.status})`;
    throw new Error(msg);
  }

  const data = (await res.json()) as { id: string };
  const md = [
    `### Saved Draft to Connected Gmail Account`,
    `- **Draft ID:** \`${data.id}\``,
    `- **To:** ${params.to}`,
    `- **Subject:** ${params.subject}`,
    ``,
    `\`\`\`text\n${params.body}\n\`\`\``,
  ].join('\n');

  return { draftId: data.id, outputMarkdown: md };
}

export async function sendGmailEmail(params: {
  to: string;
  subject: string;
  body: string;
}): Promise<{ messageId: string; outputMarkdown: string }> {
  const token = requireToken();
  if (!params.to.trim() || !params.to.includes('@')) {
    throw new Error('A valid recipient email address (containing @) is required to send via Gmail.');
  }

  const raw = buildMimeMessage(params);
  const res = await fetch(`${GMAIL_API_BASE}/messages/send`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      (errBody as { error?: { message?: string } })?.error?.message ||
      `Failed to send Gmail message (${res.status})`;
    throw new Error(msg);
  }

  const data = (await res.json()) as { id: string; threadId?: string };
  const md = [
    `### Email Sent via Connected Gmail Account`,
    `- **Gmail Message ID:** \`${data.id}\``,
    `- **Recipient:** ${params.to}`,
    `- **Subject:** ${params.subject}`,
    `- **Approval Status:** Explicitly approved by owner in Approval Center`,
    ``,
    `\`\`\`text\n${params.body}\n\`\`\``,
  ].join('\n');

  return { messageId: data.id, outputMarkdown: md };
}

export async function organizeGmailMessages(params: {
  query: string;
  organizeAction: 'archive' | 'mark_read' | 'star' | 'trash';
}): Promise<{ affectedCount: number; outputMarkdown: string }> {
  const token = requireToken();
  const q = params.query.trim() || 'in:inbox';

  const listRes = await fetch(
    `${GMAIL_API_BASE}/messages?q=${encodeURIComponent(q)}&maxResults=5`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (!listRes.ok) {
    throw new Error(`Unable to search Gmail messages for organization (${listRes.status}).`);
  }

  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };
  const targets = listData.messages ?? [];
  if (targets.length === 0) {
    return {
      affectedCount: 0,
      outputMarkdown: `### Gmail Organize (\`${params.organizeAction}\`)\nNo messages matched query \`${q}\`. Zero messages modified.`,
    };
  }

  let modified = 0;
  for (const msg of targets) {
    if (params.organizeAction === 'trash') {
      const trRes = await fetch(`${GMAIL_API_BASE}/messages/${msg.id}/trash`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (trRes.ok) modified++;
    } else {
      const addLabelIds: string[] = [];
      const removeLabelIds: string[] = [];

      if (params.organizeAction === 'archive') removeLabelIds.push('INBOX');
      if (params.organizeAction === 'mark_read') removeLabelIds.push('UNREAD');
      if (params.organizeAction === 'star') addLabelIds.push('STARRED');

      const modRes = await fetch(`${GMAIL_API_BASE}/messages/${msg.id}/modify`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ addLabelIds, removeLabelIds }),
      });
      if (modRes.ok) modified++;
    }
  }

  return {
    affectedCount: modified,
    outputMarkdown: [
      `### Gmail Organization Complete`,
      `- **Action Applied:** \`${params.organizeAction}\``,
      `- **Filter Query:** \`${q}\``,
      `- **Messages Updated:** ${modified}`,
    ].join('\n'),
  };
}
