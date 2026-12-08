import { useEffect, type ReactNode } from 'react';
import { X } from '@phosphor-icons/react';
import { Button } from './Button';

export interface ModalProps {
  isOpen: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  actionLabel: string;
  loadingLabel?: string;
  actionVariant?: 'primary' | 'destructive';
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function Modal({
  isOpen,
  title,
  description,
  children,
  actionLabel,
  loadingLabel,
  actionVariant = 'primary',
  isLoading = false,
  onConfirm,
  onCancel,
}: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div className="w-full max-w-md bg-surface-panel border border-border-hairline rounded overflow-hidden">
        <header className="px-5 py-3.5 border-b border-border-hairline flex items-center justify-between gap-4 bg-surface-chrome">
          <h2 id="modal-title" className="text-sm font-semibold text-text-primary">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            disabled={isLoading}
            onClick={onCancel}
            className="inline-flex items-center justify-center w-7 h-7 rounded text-text-muted hover:text-text-primary hover:bg-surface-active transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-emerald disabled:opacity-50"
          >
            <X size={15} weight="bold" aria-hidden="true" />
          </button>
        </header>

        <div className="px-5 py-4 flex flex-col gap-3">
          {description && <p className="text-xs text-text-secondary leading-relaxed">{description}</p>}
          {children}
        </div>

        <footer className="px-5 py-3 border-t border-border-hairline bg-surface-chrome flex items-center justify-end gap-2.5">
          <Button variant="secondary" size="sm" disabled={isLoading} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            variant={actionVariant}
            size="sm"
            isLoading={isLoading}
            loadingText={loadingLabel}
            onClick={onConfirm}
          >
            {actionLabel}
          </Button>
        </footer>
      </div>
    </div>
  );
}
