import React, { createContext, useContext } from 'react';
import { TextStyle, Vec3 } from '../../types/workspace';

export interface RegisteredLabelEntry {
  key: string;
  kind: 'node' | 'path';
  nodeId?: string;
  text: string;
  style: TextStyle;
  anchorWorld: Vec3;
  labelWorldPos: Vec3;
  selected: boolean;
  hovered: boolean;
  editing: boolean;
  manuallyPositioned: boolean;
  elRef: React.RefObject<HTMLDivElement | null>;
}

export interface LabelLayoutContextValue {
  registerLabel: (entry: RegisteredLabelEntry) => void;
  unregisterLabel: (key: string) => void;
  setLabelInteracting: (interacting: boolean) => void;
}

export const LabelLayoutContext = createContext<LabelLayoutContextValue>({
  registerLabel: () => {},
  unregisterLabel: () => {},
  setLabelInteracting: () => {},
});

export const useLabelLayout = () => useContext(LabelLayoutContext);
