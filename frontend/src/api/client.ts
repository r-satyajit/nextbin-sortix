import type {
  AuditLogOut,
  BinDropOut,
  BinOut,
  BinPowerAction,
  DashboardSummaryResponse,
  DisputeOut,
  DisputeResolvePayload,
  DisputeResolveResponse,
  EconomicsOverviewResponse,
  EmployeeCreatePayload,
  EmployeeOut,
  EmployeeUpdatePayload,
  LeaderboardEntryOut,
  LoginResponse,
  RateCardOut,
  RateCardUpdateItem,
  RevenueSplitOut,
  RevenueSplitUpdatePayload,
  SimulateDropPayload,
  SimulateDropResponse,
  SimulateFillsPayload,
  TierRuleOut,
  TierRuleUpdateItem,
  VisionClassifyResponse,
  VisionProviderStatusResponse,
  VisionRunOut,
  WasteCategory,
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
  if (!resolvedHeaders.has('Content-Type') && rest.body && !(rest.body instanceof FormData)) {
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

  getBin(token: string, binCode: string): Promise<BinOut> {
    return request<BinOut>(`/bins/${encodeURIComponent(binCode)}`, { token });
  },

  simulateFills(
    token: string,
    binCode: string,
    payload: SimulateFillsPayload,
  ): Promise<BinOut> {
    return request<BinOut>(`/bins/${encodeURIComponent(binCode)}/simulate-fills`, {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },

  getBinDrops(
    token: string,
    binCode: string,
    category?: WasteCategory,
    limit = 10,
  ): Promise<BinDropOut[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (category) {
      params.set('category', category);
    }
    return request<BinDropOut[]>(
      `/bins/${encodeURIComponent(binCode)}/drops?${params.toString()}`,
      { token },
    );
  },

  getBinHistory(token: string, binCode: string, limit = 25): Promise<AuditLogOut[]> {
    return request<AuditLogOut[]>(
      `/bins/${encodeURIComponent(binCode)}/history?limit=${limit}`,
      { token },
    );
  },

  powerBin(token: string, binCode: string, action: BinPowerAction): Promise<BinOut> {
    return request<BinOut>(`/bins/${encodeURIComponent(binCode)}/power`, {
      method: 'POST',
      token,
      body: JSON.stringify({ action }),
    });
  },

  unlockBin(token: string, binCode: string): Promise<BinOut> {
    return request<BinOut>(`/bins/${encodeURIComponent(binCode)}/unlock`, {
      method: 'POST',
      token,
    });
  },

  resetBags(
    token: string,
    binCode: string,
    categories: WasteCategory[],
  ): Promise<BinOut> {
    return request<BinOut>(`/bins/${encodeURIComponent(binCode)}/reset-bags`, {
      method: 'POST',
      token,
      body: JSON.stringify({ categories }),
    });
  },

  lockBin(token: string, binCode: string): Promise<BinOut> {
    return request<BinOut>(`/bins/${encodeURIComponent(binCode)}/lock`, {
      method: 'POST',
      token,
    });
  },

  simulateDrop(
    token: string,
    binCode: string,
    payload: SimulateDropPayload,
  ): Promise<SimulateDropResponse> {
    return request<SimulateDropResponse>(
      `/bins/${encodeURIComponent(binCode)}/simulate-drop`,
      {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      },
    );
  },

  classifyImage(
    token: string,
    file: Blob,
    filename = 'capture.jpg',
  ): Promise<VisionClassifyResponse> {
    const formData = new FormData();
    formData.append('file', file, filename);
    return request<VisionClassifyResponse>('/vision/classify', {
      method: 'POST',
      token,
      body: formData,
    });
  },

  getVisionProvider(token: string): Promise<VisionProviderStatusResponse> {
    return request<VisionProviderStatusResponse>('/vision/provider', { token });
  },

  switchVisionProvider(
    token: string,
    provider: string,
  ): Promise<VisionProviderStatusResponse> {
    return request<VisionProviderStatusResponse>('/vision/provider', {
      method: 'PUT',
      token,
      body: JSON.stringify({ provider }),
    });
  },

  getVisionRuns(token: string, limit = 20): Promise<VisionRunOut[]> {
    return request<VisionRunOut[]>(`/vision/runs?limit=${limit}`, { token });
  },

  getLeaderboard(token: string): Promise<LeaderboardEntryOut[]> {
    return request<LeaderboardEntryOut[]>('/economics/leaderboard', { token });
  },

  getDisputes(token: string, status?: string): Promise<DisputeOut[]> {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return request<DisputeOut[]>(`/disputes${query}`, { token });
  },

  resolveDispute(
    token: string,
    disputeCode: string,
    payload: DisputeResolvePayload,
  ): Promise<DisputeResolveResponse> {
    return request<DisputeResolveResponse>(
      `/disputes/${encodeURIComponent(disputeCode)}/resolve`,
      {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      },
    );
  },

  getEconomicsOverview(token: string): Promise<EconomicsOverviewResponse> {
    return request<EconomicsOverviewResponse>('/economics/overview', { token });
  },

  updateRates(token: string, rates: RateCardUpdateItem[]): Promise<RateCardOut[]> {
    return request<RateCardOut[]>('/economics/rates', {
      method: 'PUT',
      token,
      body: JSON.stringify({ rates }),
    });
  },

  updateTiers(token: string, tiers: TierRuleUpdateItem[]): Promise<TierRuleOut[]> {
    return request<TierRuleOut[]>('/economics/tiers', {
      method: 'PUT',
      token,
      body: JSON.stringify({ tiers }),
    });
  },

  updateRevenueSplits(
    token: string,
    payload: RevenueSplitUpdatePayload,
  ): Promise<RevenueSplitOut> {
    return request<RevenueSplitOut>('/economics/splits', {
      method: 'PUT',
      token,
      body: JSON.stringify(payload),
    });
  },

  getEmployees(token: string): Promise<EmployeeOut[]> {
    return request<EmployeeOut[]>('/employees', { token });
  },

  createEmployee(token: string, payload: EmployeeCreatePayload): Promise<EmployeeOut> {
    return request<EmployeeOut>('/employees', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    });
  },

  updateEmployee(
    token: string,
    employeeCode: string,
    payload: EmployeeUpdatePayload,
  ): Promise<EmployeeOut> {
    return request<EmployeeOut>(`/employees/${encodeURIComponent(employeeCode)}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify(payload),
    });
  },
};
