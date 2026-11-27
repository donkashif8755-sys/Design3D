import React from 'react';

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  disabled?: boolean;
  title?: string;
  className?: string;
}

/**
 * Tactile pill toggle switch backed by an accessible sr-only switch input
 * so labels, Space-key toggling, and parent <fieldset disabled> work natively.
 */
export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  ariaLabel,
  size = 'md',
  disabled = false,
  title,
  className = '',
}) => {
  const trackCls = size === 'sm' ? 'w-7 h-4' : 'w-8 h-[18px]';
  const thumbSize = size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3';
  const translateX = size === 'sm' ? (checked ? '14px' : '2px') : checked ? '16px' : '2px';

  return (
    <label
      title={title}
      className={`inline-flex items-center gap-1.5 select-none flex-shrink-0 ${
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      } ${className}`}
      style={{ color: 'var(--text-secondary)' }}
    >
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only peer"
      />
      <span
        aria-hidden="true"
        className={`relative inline-flex items-center flex-shrink-0 rounded-full transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-purple-400 peer-disabled:opacity-50 ${trackCls}`}
        style={{
          background: checked ? 'var(--accent-primary)' : 'var(--bg-input)',
          border: `1px solid ${checked ? 'var(--accent-primary)' : 'var(--border-strong)'}`,
        }}
      >
        <span
          className={`inline-block rounded-full transition-transform duration-150 ${thumbSize}`}
          style={{
            transform: `translateX(${translateX})`,
            background: checked ? '#ffffff' : 'var(--text-secondary)',
            boxShadow: '0 1px 2px rgba(0,0,0,0.45)',
          }}
        />
      </span>
      {label !== undefined && label !== null && (
        <span className="text-[11px] font-medium whitespace-nowrap">{label}</span>
      )}
    </label>
  );
};
