'use client';

import { createContext, useContext } from 'react';

// Keep controls and filters in memory while detached charts have no measurable plot.
export const PanelVisibility = createContext(true);
export const usePanelVisible = () => useContext(PanelVisibility);
