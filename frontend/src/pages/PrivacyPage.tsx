import { Link, useNavigate } from 'react-router-dom';
import { Moon, Sun } from '@phosphor-icons/react';
import { AppShell } from '../components/layout/AppShell';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const PRIVACY_SECTIONS = [
  {
    heading: '1. Employee Account & Telemetry Data',
    body: 'The platform stores operational employee records (Employee ID, name, company email, role, account status, and bcrypt password hashes) alongside telemetry logs, hardware commands, and immutable audit entries.',
  },
  {
    heading: '2. Vision Frame & Dispute Snapshots',
    body: 'Frames submitted via the Live Vision test bench or bin chute sensors are processed exclusively to classify waste into Biodegradable, Non-Biodegradable, Metal, or Non-Segregatable categories and to resolve disputed disposal claims.',
  },
  {
    heading: '3. Session Security & Local Storage',
    body: 'Bearer authentication tokens and theme preferences are stored in browser local storage for active workstation sessions. Tokens expire automatically according to platform policy and must not be copied outside authorized company browsers.',
  },
  {
    heading: '4. Data Retention & Access Governance',
    body: 'Audit logs and wallet ledger transactions are append-only for operational safety and financial reconciliation. Role-based permissions restrict financial ledgers, vision audits, and staff administration to designated roles.',
  },
];

function PrivacyBody() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="max-w-3xl w-full mx-auto flex flex-col gap-5">
      <section className="bg-surface-panel border border-border-hairline rounded overflow-hidden">
        <header className="px-5 py-4 border-b border-border-hairline flex items-center justify-between gap-4 bg-surface-chrome">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold text-text-primary">Privacy Policy</h2>
            <span className="font-mono text-xs text-text-muted">
              SORTIX NEXTBIN Data Governance · Effective 2026-08-01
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
          {PRIVACY_SECTIONS.map((section) => (
            <div key={section.heading} className="px-5 py-4 flex flex-col gap-1.5">
              <h3 className="text-sm font-semibold text-text-primary">{section.heading}</h3>
              <p className="text-xs text-text-secondary leading-relaxed">{section.body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="flex items-center justify-between text-xs text-text-muted px-1">
        <span>SORTIX NEXTBIN Operations Engineering</span>
        <Link to="/terms" className="hover:text-text-primary transition-colors duration-100">
          Terms of Service
        </Link>
      </footer>
    </div>
  );
}

export function PrivacyPage() {
  const { isAuthenticated } = useAuth();
  const { theme, toggleTheme } = useTheme();

  if (isAuthenticated) {
    return (
      <AppShell title="Privacy Policy" defaultDrawerOpen={false}>
        <PrivacyBody />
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
        <PrivacyBody />
      </div>
      <div />
    </div>
  );
}
