import React, { useEffect, useRef, useState } from 'react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface InlineTextEditorProps {
  value: string;
  editing: boolean;
  onStartEdit?: () => void;
  onCommit: (nextValue: string) => void;
  onCancel: () => void;
  className?: string;
  style?: React.CSSProperties;
  inputClassName?: string;
  inputStyle?: React.CSSProperties;
  placeholder?: string;
  /** Render an input/textarea even on single-line rows; Shift+Enter adds a newline */
  allowMultiline?: boolean;
  stopPointerPropagation?: boolean;
}

/**
 * Shared plain-text inline editor used across 3D labels, Layers panel, Top toolbar, and Timeline.
 * - Starts with all old text selected.
 * - Enter saves; Shift+Enter inserts a newline; Esc cancels; Blur (click outside) saves.
 * - Empty trimmed value restores the previous text.
 */
export const InlineTextEditor: React.FC<InlineTextEditorProps> = ({
  value,
  editing,
  onStartEdit,
  onCommit,
  onCancel,
  className,
  style,
  inputClassName,
  inputStyle,
  placeholder,
  allowMultiline = true,
  stopPointerPropagation = true,
}) => {
  const [draft, setDraft] = useState(value);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const closedRef = useRef(false);
  const setIsEditingText = useWorkspaceStore((s) => s.setIsEditingText);

  useEffect(() => {
    if (!editing) return;
    closedRef.current = false;
    setDraft(value);
    setIsEditingText(true);

    const frame = requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    });

    return () => {
      cancelAnimationFrame(frame);
      setIsEditingText(false);
    };
  }, [editing, value, setIsEditingText]);

  const commit = () => {
    if (closedRef.current) return;
    closedRef.current = true;
    setIsEditingText(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      onCancel();
      return;
    }
    if (trimmed !== value) {
      onCommit(draft.replace(/\r\n/g, '\n').trim());
    } else {
      onCancel();
    }
  };

  const cancel = () => {
    if (closedRef.current) return;
    closedRef.current = true;
    setIsEditingText(false);
    setDraft(value);
    onCancel();
  };

  if (!editing) {
    return (
      <span
        onDoubleClick={(e) => {
          if (stopPointerPropagation) e.stopPropagation();
          onStartEdit?.();
        }}
        className={className}
        style={{
          whiteSpace: 'pre-wrap',
          ...style,
        }}
      >
        {value}
      </span>
    );
  }

  const lineCount = Math.max(1, draft.split('\n').length);

  return (
    <textarea
      ref={textareaRef}
      rows={allowMultiline ? Math.min(4, lineCount) : 1}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onPointerDown={(e) => {
        if (stopPointerPropagation) e.stopPropagation();
      }}
      onClick={(e) => {
        if (stopPointerPropagation) e.stopPropagation();
      }}
      onDoubleClick={(e) => {
        if (stopPointerPropagation) e.stopPropagation();
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
          if (e.shiftKey && allowMultiline) {
            return; // allow newline
          }
          e.preventDefault();
          commit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancel();
        }
      }}
      className={inputClassName ?? 'w-full min-w-[70px] rounded px-1.5 py-0.5 outline-none resize-none'}
      style={{
        background: 'var(--bg-input)',
        color: 'var(--text-primary)',
        border: '1.5px solid var(--accent-primary)',
        fontFamily: 'inherit',
        fontSize: 'inherit',
        fontWeight: 'inherit',
        lineHeight: 1.25,
        ...inputStyle,
      }}
    />
  );
};
