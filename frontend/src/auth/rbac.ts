import type { EmployeeRole } from '../types/api';

export interface NavModuleItem {
  id: 'fleet' | 'control' | 'vision' | 'disputes' | 'economics' | 'employees';
  label: string;
  path: string;
  description: string;
  allowedRoles: readonly EmployeeRole[];
}

export const MODULE_NAV_ITEMS: readonly NavModuleItem[] = [
  {
    id: 'fleet',
    label: 'Fleet & 3D Bin',
    path: '/fleet',
    description: 'Inspect live 4-quarter bin fill telemetry and 3D chute orientation',
    allowedRoles: ['SUPER_ADMIN', 'FIELD_STAFF', 'AI_REVIEWER', 'FINANCE_MANAGER'],
  },
  {
    id: 'control',
    label: 'Remote Control',
    path: '/control',
    description: 'Power cycling, service chassis unlock, bag reset, and lock restoration',
    allowedRoles: ['SUPER_ADMIN', 'FIELD_STAFF'],
  },
  {
    id: 'vision',
    label: 'Live Vision',
    path: '/vision',
    description: 'Webcam test bench, bounding-box inspection, and provider switching',
    allowedRoles: ['SUPER_ADMIN', 'FIELD_STAFF', 'AI_REVIEWER'],
  },
  {
    id: 'disputes',
    label: 'AI Audit',
    path: '/disputes',
    description: 'Review flagged disposal classifications and resolve customer claims',
    allowedRoles: ['SUPER_ADMIN', 'AI_REVIEWER'],
  },
  {
    id: 'economics',
    label: 'Economics',
    path: '/economics',
    description: 'Manage waste scrap rate cards, tier splits, and wallet ledgers',
    allowedRoles: ['SUPER_ADMIN', 'FINANCE_MANAGER'],
  },
  {
    id: 'employees',
    label: 'Employees',
    path: '/employees',
    description: 'Provision staff accounts, assign RBAC roles, and manage access',
    allowedRoles: ['SUPER_ADMIN'],
  },
];

export interface PermissionMatrixRow {
  label: string;
  allowedRoles: readonly EmployeeRole[];
}

export const PERMISSIONS_SNAPSHOT_ROWS: readonly PermissionMatrixRow[] = [
  {
    label: 'Fleet & 3D Bin Telemetry',
    allowedRoles: ['SUPER_ADMIN', 'FIELD_STAFF', 'AI_REVIEWER', 'FINANCE_MANAGER'],
  },
  {
    label: 'Remote Power & Lockout',
    allowedRoles: ['SUPER_ADMIN', 'FIELD_STAFF'],
  },
  {
    label: 'Bag Service & Chassis Unlock',
    allowedRoles: ['SUPER_ADMIN', 'FIELD_STAFF'],
  },
  {
    label: 'Live Vision Test Bench',
    allowedRoles: ['SUPER_ADMIN', 'FIELD_STAFF', 'AI_REVIEWER'],
  },
  {
    label: 'Economics & Rate Card',
    allowedRoles: ['SUPER_ADMIN', 'FINANCE_MANAGER'],
  },
  {
    label: 'AI Dispute Resolution',
    allowedRoles: ['SUPER_ADMIN', 'AI_REVIEWER'],
  },
  {
    label: 'Employee Access Management',
    allowedRoles: ['SUPER_ADMIN'],
  },
];

export interface RoleOperationalMeta {
  department: string;
  assignedZone: string;
  workShift: string;
  reportingManager: string;
  shiftHeadline: string;
}

export const ROLE_OPERATIONAL_META: Record<EmployeeRole, RoleOperationalMeta> = {
  SUPER_ADMIN: {
    department: 'Operations Engineering',
    assignedZone: 'All Zones',
    workShift: '08:00 – 17:00 IST',
    reportingManager: 'Operations Director',
    shiftHeadline: 'Platform Administration · All Zones',
  },
  FIELD_STAFF: {
    department: 'Field Maintenance',
    assignedZone: 'Zone A — Academic Block',
    workShift: '06:00 – 15:00 IST',
    reportingManager: 'Aarav Mehta (EMP-0001)',
    shiftHeadline: 'Field Service Shift · Zone A',
  },
  AI_REVIEWER: {
    department: 'Vision QA & Audit',
    assignedZone: 'All Zones (Remote QA)',
    workShift: '09:00 – 18:00 IST',
    reportingManager: 'Aarav Mehta (EMP-0001)',
    shiftHeadline: 'Vision QA Review · Central Queue',
  },
  FINANCE_MANAGER: {
    department: 'Scrap Economics & Treasury',
    assignedZone: 'All Zones (Ledger)',
    workShift: '09:30 – 18:30 IST',
    reportingManager: 'Operations Director',
    shiftHeadline: 'Economics & Treasury · All Zones',
  },
};

export function hasRoleAccess(
  role: EmployeeRole | undefined,
  allowedRoles?: readonly EmployeeRole[],
): boolean {
  if (!role) return false;
  if (!allowedRoles || allowedRoles.length === 0) return true;
  return allowedRoles.includes(role);
}

export function formatRequiredRolesMessage(allowedRoles: readonly EmployeeRole[]): string {
  if (allowedRoles.length === 1) {
    return `Access denied. Requires ${allowedRoles[0]} role`;
  }
  if (allowedRoles.length === 2) {
    return `Access denied. Requires ${allowedRoles[0]} or ${allowedRoles[1]} role`;
  }
  return `Access denied. Requires ${allowedRoles.slice(0, -1).join(', ')}, or ${allowedRoles[allowedRoles.length - 1]} role`;
}
