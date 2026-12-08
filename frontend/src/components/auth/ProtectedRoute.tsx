import type { ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ShieldWarning } from '@phosphor-icons/react';
import { formatRequiredRolesMessage, hasRoleAccess } from '../../auth/rbac';
import { useAuth } from '../../context/AuthContext';
import type { EmployeeRole } from '../../types/api';
import { Button } from '../ui/Button';
import { SkeletonKpiStrip, SkeletonPanel } from '../ui/Skeleton';

interface ProtectedRouteProps {
  allowedRoles?: readonly EmployeeRole[];
  children: ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const { isLoading, isAuthenticated, employee } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface-app p-6 flex flex-col gap-4">
        <SkeletonKpiStrip />
        <SkeletonPanel rows={4} />
      </div>
    );
  }

  if (!isAuthenticated || !employee) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (!hasRoleAccess(employee.role, allowedRoles)) {
    const message = allowedRoles
      ? formatRequiredRolesMessage(allowedRoles)
      : 'Access denied. Insufficient role permissions';

    return (
      <div className="min-h-screen bg-surface-app p-6 flex items-center justify-center">
        <section
          aria-label="Access denied"
          className="w-full max-w-md bg-surface-panel border border-border-hairline rounded p-6 flex flex-col gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldWarning size={20} weight="bold" className="text-accent-red shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-1">
              <h1 className="text-base font-semibold text-text-primary">Restricted Route</h1>
              <p className="text-xs text-red-text font-medium">{message}</p>
              <p className="text-xs text-text-muted">
                Signed in as <span className="font-mono text-text-secondary">{employee.employee_code}</span> ({employee.role}).
              </p>
            </div>
          </div>
          <div className="flex items-center justify-end">
            <Button variant="secondary" size="sm" onClick={() => navigate('/')}>
              Go home
            </Button>
          </div>
        </section>
      </div>
    );
  }

  return <>{children}</>;
}
