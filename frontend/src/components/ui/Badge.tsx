import type { BinState, EmployeeRole, WasteCategory } from '../../types/api';

export type BadgeTone = 'emerald' | 'blue' | 'amber' | 'red' | 'cyan' | 'slate';

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald: 'bg-emerald-tint border-accent-emerald text-emerald-text',
  blue: 'bg-blue-tint border-accent-blue text-blue-text',
  amber: 'bg-amber-tint border-accent-amber text-amber-text',
  red: 'bg-red-tint border-accent-red text-red-text',
  cyan: 'bg-cyan-tint border-accent-cyan text-cyan-text',
  slate: 'bg-slate-tint border-border-hairline text-slate-text',
};

export interface BadgeProps {
  tone?: BadgeTone;
  children: string;
  className?: string;
}

export function Badge({ tone = 'slate', children, className = '' }: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center px-2 py-0.5 rounded border font-mono text-[11px] font-semibold tracking-wide uppercase whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </span>
  );
}

export function binStateTone(state: BinState): BadgeTone {
  switch (state) {
    case 'ACTIVE':
      return 'emerald';
    case 'SERVICE_UNLOCKED':
      return 'cyan';
    case 'FULL_SHUTDOWN':
      return 'red';
    case 'MANUALLY_OFF':
      return 'slate';
  }
}

export function wasteCategoryTone(category: WasteCategory): BadgeTone {
  switch (category) {
    case 'BIODEGRADABLE':
      return 'emerald';
    case 'NON_BIODEGRADABLE':
      return 'blue';
    case 'METAL':
      return 'amber';
    case 'NON_SEGREGATABLE':
      return 'red';
  }
}

export function roleBadgeTone(role: EmployeeRole): BadgeTone {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'slate';
    case 'FIELD_STAFF':
      return 'cyan';
    case 'AI_REVIEWER':
      return 'blue';
    case 'FINANCE_MANAGER':
      return 'emerald';
  }
}
