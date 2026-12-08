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
  last_active_at?: string | null;
}

export interface EmployeeCreatePayload {
  full_name: string;
  email: string;
  password: string;
  role: EmployeeRole;
  is_active?: boolean;
}

export interface EmployeeUpdatePayload {
  full_name?: string;
  role?: EmployeeRole;
  is_active?: boolean;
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

export interface DisputeOut {
  id: number;
  dispute_code: string;
  disposal_log_id: number;
  app_user_id: number;
  user_code: string | null;
  bin_code: string | null;
  object_name: string | null;
  confidence: number | null;
  adapter_mode: string | null;
  applied_rate_inr: number | null;
  user_reward_inr: number | null;
  user_purity_rate: number | null;
  reviewer_code: string | null;
  original_category: WasteCategory;
  claimed_category: WasteCategory;
  status: string;
  snapshot_svg: string;
  bbox_json: [number, number, number, number];
  reason: string;
  review_notes: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface DisputeResolvePayload {
  decision: 'APPROVED' | 'REJECTED';
  corrected_category?: WasteCategory;
  review_notes?: string;
}

export interface DisputeResolveResponse {
  dispute: DisputeOut;
  reward_delta_inr: number;
}

export interface RateCardOut {
  category: WasteCategory;
  rate_per_item_inr: number;
  updated_at: string;
}

export interface RateCardUpdateItem {
  category: WasteCategory;
  rate_per_item_inr: number;
}

export interface TierRuleOut {
  tier_name: string;
  rank_percentile_max: number;
  min_items: number;
  user_share_pct: number;
  maintenance_share_pct: number;
  updated_at: string;
}

export interface TierRuleUpdateItem {
  tier_name: string;
  rank_percentile_max: number;
  min_items: number;
  user_share_pct: number;
  maintenance_share_pct: number;
}

export interface RevenueSplitOut {
  user_payout_pct: number;
  leaderboard_bonus_pct: number;
  maintenance_reserve_pct: number;
  updated_at: string;
}

export interface RevenueSplitUpdatePayload {
  user_payout_pct: number;
  leaderboard_bonus_pct: number;
  maintenance_reserve_pct: number;
}

export interface CategoryBreakdownOut {
  category: WasteCategory;
  item_count: number;
  total_scrap_inr: number;
  total_payout_inr: number;
}

export interface DisposalLedgerItemOut {
  id: number;
  created_at: string;
  bin_code: string;
  user_code: string | null;
  object_name: string;
  category: WasteCategory;
  confidence: number;
  applied_rate_inr: number;
  user_reward_inr: number;
  maintenance_share_inr: number;
  applied_tier_name: string;
  dispute_status: string | null;
}

export interface WalletTransactionOut {
  id: number;
  app_user_id: number;
  disposal_log_id: number | null;
  dispute_id: number | null;
  tx_type: string;
  amount_inr: number;
  balance_after_inr: number;
  description: string;
  created_at: string;
}

export interface EconomicsOverviewResponse {
  rate_cards: RateCardOut[];
  tier_rules: TierRuleOut[];
  revenue_split: RevenueSplitOut;
  total_disposals: number;
  total_scrap_value_inr: number;
  total_user_payout_inr: number;
  leaderboard_bonus_pool_inr: number;
  maintenance_reserve_inr: number;
  total_maintenance_pool_inr: number;
  category_breakdown: CategoryBreakdownOut[];
  disposal_ledger: DisposalLedgerItemOut[];
  recent_transactions: WalletTransactionOut[];
}
