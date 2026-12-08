import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Moon, Sun } from '@phosphor-icons/react';
import { ApiError } from '../api/client';
import { Button } from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import type { EmployeeRole } from '../types/api';

interface DemoAccount {
  role: EmployeeRole;
  name: string;
  email: string;
}

const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { role: 'SUPER_ADMIN', name: 'Aarav Mehta', email: 'admin@smartbin.io' },
  { role: 'FIELD_STAFF', name: 'Rohan Nair', email: 'field@smartbin.io' },
  { role: 'AI_REVIEWER', name: 'Priya Sharma', email: 'reviewer@smartbin.io' },
  { role: 'FINANCE_MANAGER', name: 'Kavita Rao', email: 'finance@smartbin.io' },
];

export function LoginPage() {
  const { isAuthenticated, signIn } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (isAuthenticated) {
    const redirectTo = (location.state as { from?: string } | null)?.from || '/';
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Enter both email and password to sign in');
      return;
    }

    setIsSubmitting(true);
    try {
      await signIn(trimmedEmail, password);
      const redirectTo = (location.state as { from?: string } | null)?.from || '/';
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Unable to reach authentication service. Retry shortly');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const applyDemoAccount = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('Admin@123');
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen flex flex-col justify-between bg-surface-app text-text-primary px-6 py-6 relative">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        style={{ top: '24px', right: '24px' }}
        className="fixed z-30 inline-flex items-center justify-center w-8 h-8 rounded bg-surface-panel border border-border-hairline text-text-muted hover:text-text-primary hover:bg-surface-active transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald"
      >
        {theme === 'light' ? (
          <Moon size={16} weight="regular" aria-hidden="true" />
        ) : (
          <Sun size={16} weight="regular" aria-hidden="true" />
        )}
      </button>

      <div className="h-4" aria-hidden="true" />

      <main className="w-full flex flex-col items-center justify-center my-6">
        <div className="w-[420px] max-w-full flex flex-col gap-4">
          <section
            aria-label="Sign in"
            className="bg-surface-panel border border-border-hairline rounded p-7 flex flex-col gap-5"
          >
            <header className="pb-4 border-b border-border-hairline flex flex-col gap-1">
              <h1 className="text-base font-bold uppercase tracking-wider text-text-primary">
                SORTIX NEXTBIN
              </h1>
              <p className="text-xs text-text-muted">Log into your existing account</p>
            </header>

            <form className="flex flex-col gap-4" onSubmit={(e) => void handleSubmit(e)}>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="signin-email" className="text-xs font-medium text-text-secondary">
                  Email
                </label>
                <input
                  id="signin-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@smartbin.io"
                  autoComplete="username"
                  disabled={isSubmitting}
                  className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2.5 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="signin-password"
                  className="text-xs font-medium text-text-secondary"
                >
                  Password
                </label>
                <input
                  id="signin-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  disabled={isSubmitting}
                  className="w-full bg-surface-chrome border border-border-hairline rounded px-3 py-2.5 text-xs text-text-primary placeholder-text-muted focus:outline-none focus:border-accent-emerald"
                />
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded bg-red-tint border border-accent-red text-xs text-red-text font-medium"
                >
                  {errorMessage}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                isLoading={isSubmitting}
                loadingText="Signing in"
                className="mt-1 w-full py-2.5"
              >
                Sign in
              </Button>
            </form>
          </section>

          <section
            aria-label="Local Demo Credentials"
            className="bg-surface-chrome border border-border-hairline rounded p-4 flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-text-primary">Local Demo Credentials</h2>
              <span className="font-mono text-[11px] text-text-muted">Pass: Admin@123</span>
            </div>

            <div className="divide-y divide-border-hairline border border-border-hairline rounded bg-surface-panel overflow-hidden">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  onClick={() => applyDemoAccount(acct.email)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-surface-active transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-emerald"
                >
                  <span className="font-mono text-[11px] font-semibold text-text-secondary">
                    {acct.role}
                  </span>
                  <span className="font-mono text-xs text-text-primary">{acct.email}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </main>

      <footer className="w-full flex items-center justify-center gap-2 text-xs text-text-muted">
        <Link to="/terms" className="hover:text-text-primary transition-colors duration-100">
          Terms of Service
        </Link>
        <span aria-hidden="true">·</span>
        <Link to="/privacy" className="hover:text-text-primary transition-colors duration-100">
          Privacy Policy
        </Link>
      </footer>
    </div>
  );
}
