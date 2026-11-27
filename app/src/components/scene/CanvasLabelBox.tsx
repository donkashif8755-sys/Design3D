import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { TextStyle, Vec3 } from '../../types/workspace';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { InlineTextEditor } from '../common/InlineTextEditor';
import { hexToRgba } from '../inspector/TextStyleSection';
import { useLabelLayout } from './LabelLayoutContext';
import { clampNum, computeZoomLabelScale } from '../../engine/labelLayout';

interface CanvasLabelBoxProps {
  labelKey: string;
  kind: 'node' | 'path';
  nodeId?: string;
  text: string;
  editValue: string;
  style: TextStyle;
  anchorWorld: Vec3;
  labelWorldPos: Vec3;
  currentOffset?: Vec3;
  borderColor: string;
  selected: boolean;
  hovered: boolean;
  editing: boolean;
  blocked: boolean;
  dragLocked?: boolean;
  manuallyPositioned: boolean;
  hasMovedOffset: boolean;
  dimmed?: boolean;
  roundedFull?: boolean;
  prefixNode?: React.ReactNode;
  titleHint?: string;
  onSelect: (e: React.PointerEvent<HTMLDivElement>) => void;
  onStartEdit: () => void;
  onCommitEdit: (nextValue: string) => void;
  onCancelEdit: () => void;
  onHoverChange?: (hover: boolean) => void;
  onUpdateOffset: (nextOffset: Vec3, recordHistory: boolean) => void;
  onUpdateWidth: (nextWidth: number, recordHistory: boolean) => void;
}

export const CanvasLabelBox: React.FC<CanvasLabelBoxProps> = ({
  labelKey,
  kind,
  nodeId,
  text,
  editValue,
  style,
  anchorWorld,
  labelWorldPos,
  currentOffset,
  borderColor,
  selected,
  hovered,
  editing,
  blocked,
  dragLocked = false,
  manuallyPositioned,
  hasMovedOffset,
  dimmed = false,
  roundedFull = false,
  prefixNode,
  titleHint,
  onSelect,
  onStartEdit,
  onCommitEdit,
  onCancelEdit,
  onHoverChange,
  onUpdateOffset,
  onUpdateWidth,
}) => {
  const { camera, gl } = useThree();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const pushHistorySnapshot = useWorkspaceStore((s) => s.pushHistorySnapshot);
  const { registerLabel, unregisterLabel, setLabelInteracting } = useLabelLayout();

  useEffect(() => {
    registerLabel({
      key: labelKey,
      kind,
      nodeId,
      text: editing ? editValue : text,
      style,
      anchorWorld,
      labelWorldPos,
      selected,
      hovered,
      editing,
      manuallyPositioned,
      elRef: wrapperRef,
    });
    return () => {
      unregisterLabel(labelKey);
    };
  }, [
    labelKey,
    kind,
    nodeId,
    text,
    editValue,
    style,
    anchorWorld,
    labelWorldPos,
    selected,
    hovered,
    editing,
    manuallyPositioned,
    registerLabel,
    unregisterLabel,
  ]);

  const startDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (blocked || editing || e.button !== 0) return;
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const origOffset: Vec3 = currentOffset
      ? [...currentOffset]
      : [
          labelWorldPos[0] - anchorWorld[0],
          labelWorldPos[1] - anchorWorld[1],
          labelWorldPos[2] - anchorWorld[2],
        ];
    const startWorld = new THREE.Vector3(...labelWorldPos);
    let dragging = false;

    const onMove = (ev: PointerEvent) => {
      if (dragLocked) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dragging && Math.hypot(dx, dy) > 4) {
        dragging = true;
        setLabelInteracting(true);
        pushHistorySnapshot();
      }
      if (!dragging) return;

      const w = Math.max(1, gl.domElement.clientWidth);
      const h = Math.max(1, gl.domElement.clientHeight);
      camera.updateMatrixWorld();
      const ndc = startWorld.clone().project(camera);
      const shiftedNdc = new THREE.Vector3(
        ndc.x + (dx / w) * 2,
        ndc.y - (dy / h) * 2,
        ndc.z
      );
      const movedWorld = shiftedNdc.unproject(camera);
      const delta = movedWorld.sub(startWorld);

      onUpdateOffset(
        [
          Number((origOffset[0] + delta.x).toFixed(3)),
          Number((origOffset[1] + delta.y).toFixed(3)),
          Number((origOffset[2] + delta.z).toFixed(3)),
        ],
        false
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (dragging) {
        setLabelInteracting(false);
      } else {
        onSelect(e);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResizeWidth = (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
    if (blocked || dragLocked || editing || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    setLabelInteracting(true);
    pushHistorySnapshot();

    const startX = e.clientX;
    const measuredW = boxRef.current?.offsetWidth ?? style.boxWidth ?? 120;
    const dist = camera.position.distanceTo(new THREE.Vector3(...labelWorldPos));
    const zoomScale = computeZoomLabelScale(
      dist,
      camera instanceof THREE.OrthographicCamera,
      camera instanceof THREE.OrthographicCamera ? camera.zoom : 42
    );

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      // Centered Html wrapper grows symmetrically, so * 2 keeps dragged edge aligned with cursor
      const deltaW = ((side === 'right' ? dx : -dx) * 2) / Math.max(0.5, zoomScale);
      const nextW = clampNum(Math.round(measuredW + deltaW), 60, 360);
      onUpdateWidth(nextW, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setLabelInteracting(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const padPx = clampNum(style.padding ?? 3, 1, 16);
  const showBorder = style.showBorder !== false;
  const hasFixedWidth = style.boxWidth != null && style.boxWidth > 0;
  const hAlign = style.align ?? 'center';
  const vAlign = style.vAlign ?? 'middle';
  const textFill = hexToRgba(style.color, style.colorOpacity ?? 1);
  const justifyCss =
    hAlign === 'left' ? 'flex-start' : hAlign === 'right' ? 'flex-end' : 'center';
  const alignItemsCss =
    vAlign === 'top' ? 'flex-start' : vAlign === 'bottom' ? 'flex-end' : 'center';

  return (
    <group>
      {hasMovedOffset && (
        <Line
          points={[anchorWorld, labelWorldPos]}
          color={selected ? '#c084fc' : '#94a3b8'}
          lineWidth={1}
          dashed
          dashSize={0.14}
          gapSize={0.09}
          transparent
          opacity={0.78}
        />
      )}

      <Html
        position={labelWorldPos}
        center
        zIndexRange={selected ? [300, 260] : hovered ? [220, 180] : kind === 'node' ? [60, 30] : [25, 10]}
      >
        <div
          ref={wrapperRef}
          style={{
            transformOrigin: 'center center',
            willChange: 'transform',
            position: 'relative',
            display: 'inline-block',
          }}
        >
          <div
            ref={boxRef}
            onPointerDown={startDragMove}
            onDoubleClick={(e) => {
              if (blocked || dragLocked) return;
              e.stopPropagation();
              onStartEdit();
            }}
            onPointerEnter={() => {
              if (!blocked) onHoverChange?.(true);
            }}
            onPointerLeave={() => {
              onHoverChange?.(false);
            }}
            title={titleHint}
            style={{
              position: 'relative',
              pointerEvents: blocked ? 'none' : 'auto',
              cursor: blocked ? 'default' : dragLocked ? 'pointer' : editing ? 'text' : 'grab',
              background: hexToRgba(style.bgColor, style.bgOpacity),
              color: textFill,
              border: showBorder
                ? `1.5px solid ${borderColor}`
                : selected
                ? `1px dashed ${borderColor}`
                : '1.5px solid transparent',
              boxShadow: selected
                ? kind === 'path'
                  ? '0 0 0 2px rgba(192,132,252,0.35)'
                  : 'var(--shadow-tactile)'
                : 'none',
              borderRadius: hasFixedWidth ? '6px' : roundedFull ? '999px' : '6px',
              padding: `${Math.max(1, padPx - 1)}px ${padPx + 3}px`,
              fontSize: `${style.size}px`,
              fontWeight: style.bold ? 700 : 400,
              fontStyle: style.italic ? 'italic' : 'normal',
              lineHeight: 1.22,
              width: hasFixedWidth ? `${style.boxWidth}px` : 'max-content',
              maxWidth: hasFixedWidth ? `${style.boxWidth}px` : '240px',
              minHeight: vAlign !== 'middle' ? `${Math.max(28, style.size * 2.1)}px` : undefined,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              textAlign: hAlign,
              fontFamily: '"JetBrains Mono", monospace',
              letterSpacing: '-0.02em',
              opacity: dimmed && !editing ? 0.35 : 0.96,
              display: 'inline-flex',
              alignItems: alignItemsCss,
              justifyContent: justifyCss,
              gap: '4px',
              userSelect: editing ? 'text' : 'none',
            }}
          >
            {prefixNode}
            {editing ? (
              <InlineTextEditor
                value={editValue}
                editing={true}
                onCommit={onCommitEdit}
                onCancel={onCancelEdit}
                inputStyle={{
                  minWidth: '72px',
                  width: '100%',
                  color: textFill,
                  textAlign: hAlign,
                  fontSize: `${style.size}px`,
                  fontWeight: style.bold ? 700 : 400,
                  fontStyle: style.italic ? 'italic' : 'normal',
                }}
              />
            ) : (
              <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</span>
            )}

            {/* Left & Right Box Width Resize Handles */}
            {selected && !editing && !blocked && !dragLocked && (
              <>
                <div
                  onPointerDown={(e) => startResizeWidth('left', e)}
                  title="Drag to resize box width"
                  style={{
                    position: 'absolute',
                    left: '-4px',
                    top: '20%',
                    bottom: '20%',
                    width: '6px',
                    borderRadius: '3px',
                    background: '#a78bfa',
                    cursor: 'ew-resize',
                    opacity: 0.9,
                  }}
                />
                <div
                  onPointerDown={(e) => startResizeWidth('right', e)}
                  title="Drag to resize box width"
                  style={{
                    position: 'absolute',
                    right: '-4px',
                    top: '20%',
                    bottom: '20%',
                    width: '6px',
                    borderRadius: '3px',
                    background: '#a78bfa',
                    cursor: 'ew-resize',
                    opacity: 0.9,
                  }}
                />
              </>
            )}
          </div>
        </div>
      </Html>
    </group>
  );
};
