import React, { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { COMPONENT_SCHEMAS } from '../../schema/componentRegistry';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

export const CommandSearchModal: React.FC = () => {
  const [query, setQuery] = useState('');
  const searchOpen = useWorkspaceStore((s) => s.searchOpen);
  const setSearchOpen = useWorkspaceStore((s) => s.setSearchOpen);
  const addNode = useWorkspaceStore((s) => s.addNode);
  const activeScene = useWorkspaceStore((s) => s.getActiveScene());
  const selectNode = useWorkspaceStore((s) => s.selectNode);

  useEffect(() => {
    if (searchOpen) setQuery('');
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, setSearchOpen]);

  if (!searchOpen) return null;

  const q = query.trim().toLowerCase();
  const schemas = Object.values(COMPONENT_SCHEMAS).filter(
    (s) =>
      !q ||
      s.label.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q) ||
      s.shortDesc.toLowerCase().includes(q)
  );
  const sceneMatches = activeScene.nodes.filter(
    (n) => !q || n.name.toLowerCase().includes(q) || n.type.toLowerCase().includes(q)
  );

  return (
    <div
      className="fixed inset-0 z-[110] flex items-start justify-center pt-20 px-4"
      style={{ background: 'rgba(10, 9, 8, 0.65)', backdropFilter: 'blur(3px)' }}
      onClick={() => setSearchOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search 3D components and objects"
        className="w-full max-w-lg rounded-xl overflow-hidden"
        style={{
          background: 'var(--bg-panel)',
          border: '1.5px solid var(--border-strong)',
          boxShadow: 'var(--shadow-panel)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-2.5 px-3.5 py-2.5 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search size={15} style={{ color: 'var(--accent-secondary)' }} />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Spawn any 3D component or jump to object in scene..."
            className="flex-1 bg-transparent outline-none text-[13px]"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            onClick={() => setSearchOpen(false)}
            aria-label="Close search"
            className="p-1 opacity-70 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-2">
          {sceneMatches.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
                In Current Scene ({sceneMatches.length})
              </div>
              {sceneMatches.slice(0, 6).map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    selectNode(n.id);
                    setSearchOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[7px] text-left hover:opacity-90"
                  style={{ background: 'var(--bg-card)' }}
                >
                  <span className="text-[12.5px] font-semibold">{n.name}</span>
                  <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                    Select {n.type}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div>
            <div className="px-2 py-1 text-[10px] font-bold uppercase" style={{ color: 'var(--text-muted)' }}>
              Add 3D Component ({schemas.length})
            </div>
            <div className="space-y-0.5">
              {schemas.slice(0, 14).map((sc) => (
                <button
                  key={sc.type}
                  onClick={() => {
                    addNode(sc.type);
                    setSearchOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-[7px] text-left transition-colors"
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'var(--bg-accent-soft)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-semibold">{sc.label}</div>
                    <div className="text-[10.5px] truncate" style={{ color: 'var(--text-muted)' }}>
                      {sc.shortDesc}
                    </div>
                  </div>
                  <Plus size={14} style={{ color: 'var(--accent-secondary)', flexShrink: 0 }} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
