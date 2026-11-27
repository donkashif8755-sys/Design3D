import React from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { STORAGE_KEY, CORRUPTED_BACKUP_KEY } from '../../store/useWorkspaceStore';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scope?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error ?? 'Unknown error'),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.scope ?? 'app'}]`, error, info);
  }

  private handleDownloadBackup = () => {
    try {
      const backup =
        localStorage.getItem(CORRUPTED_BACKUP_KEY) ??
        localStorage.getItem(STORAGE_KEY) ??
        '{}';
      const blob = new Blob([backup], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexus3d-recovery-backup-${Date.now()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Ignore download errors inside recovery UI
    }
  };

  private handleSafeReset = () => {
    try {
      const existing = localStorage.getItem(STORAGE_KEY);
      if (existing && !localStorage.getItem(CORRUPTED_BACKUP_KEY)) {
        localStorage.setItem(CORRUPTED_BACKUP_KEY, existing);
      }
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures
    }
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="w-full h-full min-h-[240px] flex items-center justify-center p-6"
        style={{ background: 'var(--bg-app, #141312)', color: 'var(--text-primary, #f4efe6)' }}
      >
        <div
          className="max-w-lg w-full rounded-xl p-5 space-y-3"
          style={{
            background: 'var(--bg-panel, #1d1b18)',
            border: '1.5px solid var(--border-strong, #433e38)',
            boxShadow: 'var(--shadow-panel)',
          }}
        >
          <div className="flex items-center gap-2 text-amber-400 font-bold text-[14px]">
            <AlertTriangle size={18} />
            <span>Workspace Render Recovery ({this.props.scope ?? 'Application'})</span>
          </div>
          <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary, #a8a095)' }}>
            An unexpected error interrupted rendering. Your existing workspace data in browser
            storage has not been wiped. You can retry, download a raw JSON backup first, or reset
            to a clean workspace after saving your backup.
          </p>
          {this.state.errorMessage && (
            <pre
              className="text-[11px] p-2.5 rounded overflow-x-auto max-h-28"
              style={{
                background: 'var(--bg-input, #171513)',
                border: '1px solid var(--border-subtle, #2e2a26)',
                color: '#fca5a5',
              }}
            >
              {this.state.errorMessage}
            </pre>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="px-3 py-1.5 rounded-[7px] text-[12px] font-semibold flex items-center gap-1.5"
              style={{
                background: 'var(--bg-accent-soft, rgba(139,92,246,0.14))',
                border: '1px solid var(--border-accent, #8b5cf6)',
                color: 'var(--accent-secondary, #a78bfa)',
              }}
            >
              <RotateCcw size={13} /> Retry Render
            </button>
            <button
              type="button"
              onClick={this.handleDownloadBackup}
              className="px-3 py-1.5 rounded-[7px] text-[12px] font-semibold flex items-center gap-1.5"
              style={{
                background: 'var(--bg-pill, #25221e)',
                border: '1px solid var(--border-subtle, #2e2a26)',
              }}
            >
              <Download size={13} /> Download Raw Backup
            </button>
            <button
              type="button"
              onClick={this.handleSafeReset}
              className="px-3 py-1.5 rounded-[7px] text-[12px] font-semibold text-red-400"
              style={{
                background: 'var(--bg-pill, #25221e)',
                border: '1px solid var(--border-subtle, #2e2a26)',
              }}
            >
              Backup &amp; Reset Storage
            </button>
          </div>
        </div>
      </div>
    );
  }
}
