import type {
  AuditLogOut,
  BinOut,
  DashboardSummaryResponse,
  EmployeeOut,
  LoginResponse,
} from '../types/api';

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1'
).replace(/\/$/, '');

export const WS_BASE_URL =
  import.meta.env.VITE_WS_URL || 'ws://localhost:8000/api/v1/ws/telemetry';

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

interface RequestOptions extends RequestInit {
  token?: string | null;
  suppressUnauthorizedHandler?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, suppressUnauthorizedHandler = false, headers, ...rest } = options;
  const resolvedHeaders = new Headers(headers);
  if (!resolvedHeaders.has('Content-Type') && rest.body) {
    resolvedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    resolvedHeaders.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: resolvedHeaders,
    });
  } catch {
    throw new ApiError(0, 'Network unreachable. Verify the backend server is running');
  }

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    let detail = `Request failed with status ${response.status}`;
    if (payload && typeof payload === 'object' && 'detail' in payload) {
      const rawDetail = (payload as { detail: unknown }).detail;
      if (typeof rawDetail === 'string') {
        detail = rawDetail;
      } else if (Array.isArray(rawDetail) && rawDetail.length > 0) {
        const first = rawDetail[0] as { msg?: string };
        if (first?.msg) {
          detail = first.msg;
        }
      }
    }

    if (response.status === 401 && !suppressUnauthorizedHandler && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(response.status, detail);
  }

  return payload as T;
}

export const apiClient = {
  login(email: string, password: string): Promise<LoginResponse> {
    return request<LoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      suppressUnauthorizedHandler: true,
    });
  },

  logout(token: string): Promise<{ detail: string }> {
    return request<{ detail: string }>('/auth/logout', {
      method: 'POST',
      token,
      suppressUnauthorizedHandler: true,
    });
  },

  getMe(token: string): Promise<EmployeeOut> {
    return request<EmployeeOut>('/auth/me', { token });
  },

  updatePassword(
    token: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ detail: string }> {
    return request<{ detail: string }>('/profile/password', {
      method: 'POST',
      token,
      suppressUnauthorizedHandler: true,
      body: JSON.stringify({
        current_password: currentPassword,
        new_password: newPassword,
      }),
    });
  },

  getMyActions(token: string, limit = 10): Promise<AuditLogOut[]> {
    return request<AuditLogOut[]>(`/profile/actions?limit=${limit}`, { token });
  },

  getDashboardSummary(token: string): Promise<DashboardSummaryResponse> {
    return request<DashboardSummaryResponse>('/dashboard/summary', { token });
  },

  getBins(token: string): Promise<BinOut[]> {
    return request<BinOut[]>('/bins', { token });
  },
};
