import { NavLink, useNavigate } from 'react-router-dom';
import {
  CheckSquareOffset,
  Cube,
  CurrencyInr,
  FileText,
  House,
  IdentificationBadge,
  ShieldCheck,
  SignOut,
  Sliders,
  User,
  VideoCamera,
} from '@phosphor-icons/react';
import { MODULE_NAV_ITEMS, type NavModuleItem } from '../../auth/rbac';
import { useAuth } from '../../context/AuthContext';

interface HamburgerDrawerProps {
  isOpen: boolean;
  pendingDisputesCount?: number;
  onNavigate?: () => void;
}

function ModuleIcon({ id, active }: { id: NavModuleItem['id']; active: boolean }) {
  const colorClass = active ? 'text-accent-emerald' : 'text-text-muted';
  switch (id) {
    case 'fleet':
      return <Cube size={16} weight="regular" className={`${colorClass} shrink-0`} aria-hidden="true" />;
    case 'control':
      return <Sliders size={16} weight="regular" className={`${colorClass} shrink-0`} aria-hidden="true" />;
    case 'vision':
      return <VideoCamera size={16} weight="regular" className={`${colorClass} shrink-0`} aria-hidden="true" />;
    case 'disputes':
      return <CheckSquareOffset size={16} weight="regular" className={`${colorClass} shrink-0`} aria-hidden="true" />;
    case 'economics':
      return <CurrencyInr size={16} weight="regular" className={`${colorClass} shrink-0`} aria-hidden="true" />;
    case 'employees':
      return <IdentificationBadge size={16} weight="regular" className={`${colorClass} shrink-0`} aria-hidden="true" />;
  }
}

export function HamburgerDrawer({
  isOpen,
  pendingDisputesCount,
  onNavigate,
}: HamburgerDrawerProps) {
  const { hasRole, signOut } = useAuth();
  const navigate = useNavigate();

  const visibleModules = MODULE_NAV_ITEMS.filter((item) => hasRole(item.allowedRoles));

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <aside
      aria-label="Primary navigation"
      aria-hidden={!isOpen}
      style={{ width: isOpen ? '220px' : '0px', transition: 'width 150ms ease' }}
      className={[
        'shrink-0 bg-surface-panel flex flex-col justify-between overflow-hidden',
        isOpen ? 'border-r border-border-hairline' : 'border-r-0 pointer-events-none',
      ].join(' ')}
    >
      <div className="w-[220px] p-3 flex flex-col gap-1">
        <div className="px-2.5 py-2 mb-1">
          <span className="text-xs font-semibold tracking-wider uppercase text-text-secondary">
            Operations Platform
          </span>
        </div>

        <nav className="flex flex-col gap-1">
          <NavLink
            to="/"
            end
            onClick={onNavigate}
            className={({ isActive }) =>
              [
                'flex items-center gap-2.5 px-2.5 py-2 rounded text-sm transition-colors duration-100',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald',
                isActive
                  ? 'bg-surface-active text-text-primary font-medium border border-border-hairline'
                  : 'text-text-secondary hover:bg-surface-active hover:text-text-primary border border-transparent',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <House
                  size={16}
                  weight="regular"
                  className={isActive ? 'text-accent-emerald shrink-0' : 'text-text-muted shrink-0'}
                  aria-hidden="true"
                />
                <span className="truncate">Home</span>
              </>
            )}
          </NavLink>

          {visibleModules.map((item) => (
            <NavLink
              key={item.id}
              to={item.path}
              onClick={onNavigate}
              className={({ isActive }) =>
                [
                  'flex items-center justify-between gap-2 px-2.5 py-2 rounded text-sm transition-colors duration-100',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald',
                  isActive
                    ? 'bg-surface-active text-text-primary font-medium border border-border-hairline'
                    : 'text-text-secondary hover:bg-surface-active hover:text-text-primary border border-transparent',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ModuleIcon id={item.id} active={isActive} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'disputes' &&
                    typeof pendingDisputesCount === 'number' &&
                    pendingDisputesCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-surface-active border border-border-hairline font-mono text-xs font-medium text-text-secondary">
                        {pendingDisputesCount}
                      </span>
                    )}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="w-[220px] p-3 border-t border-border-hairline flex flex-col gap-1">
        <NavLink
          to="/profile"
          onClick={onNavigate}
          className={({ isActive }) =>
            [
              'flex items-center gap-2.5 px-2.5 py-1.5 rounded text-sm transition-colors duration-100',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald',
              isActive
                ? 'bg-surface-active text-text-primary font-medium border border-border-hairline'
                : 'text-text-secondary hover:bg-surface-active hover:text-text-primary border border-transparent',
            ].join(' ')
          }
        >
          {({ isActive }) => (
            <>
              <User
                size={16}
                weight="regular"
                className={isActive ? 'text-accent-emerald shrink-0' : 'text-text-muted shrink-0'}
                aria-hidden="true"
              />
              <span className="truncate">Profile</span>
            </>
          )}
        </NavLink>

        <NavLink
          to="/terms"
          onClick={onNavigate}
          className={({ isActive }) =>
            [
              'flex items-center gap-2.5 px-2.5 py-1.5 rounded text-xs transition-colors duration-100',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald',
              isActive
                ? 'bg-surface-active text-text-primary font-medium border border-border-hairline'
                : 'text-text-muted hover:bg-surface-active hover:text-text-primary border border-transparent',
            ].join(' ')
          }
        >
          <FileText size={15} weight="regular" className="shrink-0" aria-hidden="true" />
          <span className="truncate">Terms of Service</span>
        </NavLink>

        <NavLink
          to="/privacy"
          onClick={onNavigate}
          className={({ isActive }) =>
            [
              'flex items-center gap-2.5 px-2.5 py-1.5 rounded text-xs transition-colors duration-100',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald',
              isActive
                ? 'bg-surface-active text-text-primary font-medium border border-border-hairline'
                : 'text-text-muted hover:bg-surface-active hover:text-text-primary border border-transparent',
            ].join(' ')
          }
        >
          <ShieldCheck size={15} weight="regular" className="shrink-0" aria-hidden="true" />
          <span className="truncate">Privacy Policy</span>
        </NavLink>

        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-left text-text-secondary hover:bg-surface-active hover:text-text-primary text-sm transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald"
        >
          <SignOut size={16} weight="regular" className="text-text-muted shrink-0" aria-hidden="true" />
          <span className="truncate">Sign out</span>
        </button>
      </div>
    </aside>
  );
}
