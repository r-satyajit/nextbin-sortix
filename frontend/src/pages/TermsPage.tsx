import { Link, useNavigate } from 'react-router-dom';
import { Moon, Sun } from '@phosphor-icons/react';
import { AppShell } from '../components/layout/AppShell';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const TERMS_SECTIONS = [
  {
    heading: '1. Platform Scope & Authorized Access',
    body: 'SORTIX NEXTBIN Operations Platform is an internal company system for monitoring smart waste segregation bins, executing remote maintenance commands, auditing AI vision classifications, and managing scrap payout economics. Access is restricted to provisioned employees under active role assignments.',
  },
  {
    heading: '2. Role Accountability & Audit Logging',
    body: 'Every sign-in, password update, bin power cycle, chassis unlock, bag reset, rate card change, tier split adjustment, and AI dispute decision is recorded in an append-only audit log attributed to your Employee ID. Shared credentials are prohibited.',
  },
  {
    heading: '3. Safety Lockout & Field Maintenance Protocol',
    body: 'Bins automatically enter FULL_SHUTDOWN when any compartment reaches 100% capacity. Field Staff and Super Admins must physically inspect and swap the full liner before invoking Reset bags and Lock bin to restore ACTIVE operation.',
  },
  {
    heading: '4. Financial Rate Cards & Dispute Integrity',
    body: 'Scrap rate modifications and customer tier revenue splits apply prospectively to subsequent disposal events while preserving historical disposal ledger snapshots. AI Reviewers must resolve disputes based strictly on captured chute frame evidence.',
  },
];

function LegalBody() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="max-w-3xl w-full mx-auto flex flex-col gap-5">
      <section className="bg-surface-panel border border-border-hairline rounded overflow-hidden">
        <header className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-4 bg-surface-chrome">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold text-text-primary">Terms of Service</h2>
            <span className="font-mono text-xs text-text-muted">
              SORTIX NEXTBIN Internal Operations Policy · Effective 2026-08-01
            </span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate(isAuthenticated ? '/' : '/login')}
          >
            {isAuthenticated ? 'Go home' : 'Sign in'}
          </Button>
        </header>

        <div className="divide-y divide-border-hairline">
          {TERMS_SECTIONS.map((section) => (
            <div key={section.heading} className="px-5 py-4 flex flex-col gap-1.5">
              <h3 className="text-sm font-semibold text-text-primary">{section.heading}</h3>
              <p className="text-xs text-text-secondary leading-relaxed">{section.body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="flex items-center justify-between text-xs text-text-muted px-1">
        <span>SORTIX NEXTBIN Operations Engineering</span>
        <Link to="/privacy" className="hover:text-text-primary transition-colors duration-100">
          Privacy Policy
        </Link>
      </footer>
    </div>
  );
}

export function TermsPage() {
  const { isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();

  if (isAuthenticated) {
    return (
      <AppShell title="Terms of Service" defaultDrawerOpen={false}>
        <LegalBody />
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-surface-app text-text-primary p-6 flex flex-col justify-between gap-6 relative">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        style={{ top: '24px', right: '24px' }}
        className="fixed z-30 inline-flex items-center justify-center w-8 h-8 rounded bg-surface-panel border border-border-hairline text-text-muted hover:text-text-primary hover:bg-surface-active transition-colors duration-100"
      >
        {theme === 'light' ? (
          <Moon size={16} weight="regular" aria-hidden="true" />
        ) : (
          <Sun size={16} weight="regular" aria-hidden="true" />
        )}
      </button>
      <div className="mt-8">
        <LegalBody />
      </div>
      <div />
    </div>
  );
}
