export type EmployeeRole =
  | 'SUPER_ADMIN'
  | 'FIELD_STAFF'
  | 'AI_REVIEWER'
  | 'FINANCE_MANAGER';

export type BinState =
  | 'ACTIVE'
  | 'FULL_SHUTDOWN'
  | 'MANUALLY_OFF'
  | 'SERVICE_UNLOCKED';

export type WasteCategory =
  | 'BIODEGRADABLE'
  | 'NON_BIODEGRADABLE'
  | 'METAL'
  | 'NON_SEGREGATABLE';

export interface EmployeeOut {
  employee_code: string;
  full_name: string;
  email: string;
  role: EmployeeRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  employee: EmployeeOut;
}

export interface HardwareCommandOut {
  id: number;
  command_type: string;
  payload_json: Record<string, unknown>;
  status: string;
  created_at: string;
  acked_at: string | null;
}

export interface BinOut {
  bin_code: string;
  location: string;
  zone: string;
  state: BinState;
  capacity_liters: number;
  fill_biodegradable: number;
  fill_non_biodegradable: number;
  fill_metal: number;
  fill_non_segregatable: number;
  device_key_prefix: string | null;
  last_heartbeat_at: string | null;
  created_at: string;
  updated_at: string;
  recent_commands: HardwareCommandOut[];
}

export interface FleetSummaryOut {
  total_bins: number;
  active_bins: number;
  full_shutdown_bins: number;
  manually_off_bins: number;
  service_unlocked_bins: number;
}

export interface PrimaryBinQuickOut {
  bin_code: string;
  location: string;
  zone: string;
  state: BinState;
  capacity_liters: number;
  fill_biodegradable: number;
  fill_non_biodegradable: number;
  fill_metal: number;
  fill_non_segregatable: number;
}

export interface AuditLogOut {
  id: number;
  actor_code: string;
  action: string;
  target_type: string;
  target_id: string;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface DashboardSummaryResponse {
  fleet: FleetSummaryOut;
  primary_bin: PrimaryBinQuickOut | null;
  total_disposals: number;
  average_purity_rate: number;
  pending_disputes_count: number;
  total_user_payout_inr: number;
  total_maintenance_pool_inr: number;
  recent_audit_logs: AuditLogOut[];
}

export interface WsTelemetryMessage {
  event: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export type BinPowerAction = 'on' | 'off';

export interface SimulateFillsPayload {
  fill_biodegradable?: number;
  fill_non_biodegradable?: number;
  fill_metal?: number;
  fill_non_segregatable?: number;
}

export interface BinDropOut {
  id: number;
  object_name: string;
  category: WasteCategory;
  confidence: number;
  user_code: string | null;
  created_at: string;
}

export type VisionProviderName = 'mock' | 'gemini' | 'yolo';

export interface VisionClassifyResponse {
  run_id: number;
  object_name: string;
  category: WasteCategory;
  chute_angle_deg: number;
  confidence: number;
  bounding_box: [number, number, number, number];
  estimated_value_inr: number;
  provider: string;
  latency_ms: number;
  raw_notes: string | null;
}

export interface VisionProviderInfo {
  name: string;
  is_configured: boolean;
}

export interface VisionProviderStatusResponse {
  active_provider: string;
  is_configured: boolean;
  available_providers: VisionProviderInfo[];
}

export interface VisionRunOut {
  id: number;
  actor_code: string;
  object_name: string;
  category: WasteCategory;
  chute_angle_deg: number;
  confidence: number;
  bounding_box: [number, number, number, number];
  estimated_value_inr: number;
  provider: string;
  latency_ms: number;
  raw_notes: string | null;
  routing_outcome: string;
  bin_code: string | null;
  disposal_log_id: number | null;
  created_at: string;
}

export interface LeaderboardEntryOut {
  rank: number;
  user_code: string;
  full_name: string;
  total_items: number;
  non_seg_count: number;
  purity_rate: number;
  leaderboard_score: number;
  tier_name: string;
  wallet_balance_inr: number;
}

export interface SimulateDropPayload {
  category: WasteCategory;
  fill_delta?: number;
  object_name?: string;
  confidence?: number;
  app_user_id?: number | null;
  user_code?: string | null;
  bbox?: [number, number, number, number] | null;
  vision_run_id?: number | null;
}

export interface SimulateDropResponse {
  disposal_log_id: number;
  bin: BinOut;
}
