const BASE = '/api';

export function getCompletionProofUrl(completionId: string): string | undefined {
  return `${BASE}/v1/completions/${encodeURIComponent(completionId)}/proof`;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(BASE + path, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    if (data?.code === 'PARENT_LOCKED') window.dispatchEvent(new Event('galo-parent-locked'));
    throw new ApiError(res.status, data?.error || `API ${path} failed: ${res.status}`, data?.code);
  }
  return res.json();
}
