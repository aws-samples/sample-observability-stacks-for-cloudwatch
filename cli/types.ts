import React from 'react';

// --- Core application types ---

export type ScreenName =
  | 'main_menu'
  | 'ecommerce_menu'
  | 'deploy'
  | 'feature_explorer'
  | 'feature_card'
  | 'status'
  | 'teardown'
  | 'phase_injection'
  | 'alarm_notification'
  | 'security_menu'
  | 'security_deploy'
  | 'security_teardown'
  | 'security_feature_explorer'
  | 'security_feature_card'
  | 'security_phase_injection'
  | 'agenticai_menu'
  | 'agenticai_deploy'
  | 'agenticai_teardown'
  | 'agenticai_feature_explorer'
  | 'agenticai_feature_card'
  | 'agenticai_invoke_agent'
  | 'region_select'
  | 'exit';

export interface AppState {
  // Per-stack deployment flags.
  ecommerce_deployed: boolean;
  security_deployed: boolean;
  agenticai_deployed: boolean;

  region: string;
  security_region: string;
  agenticai_region: string;
  visited: Record<string, boolean>;
  last_session: string;

  // Transient: which stack the RegionSelect screen is currently configuring.
  // Kept in state for context propagation; stripped from saveState() output.
  pending_region_stack: 'ecommerce' | 'security' | 'agenticai' | null;
}

// --- Navigation types ---

export interface NavigationProps {
  navigate: (screen: ScreenName) => void;
}

// Individual screens may extend with additional props
export type ScreenProps = NavigationProps;

// Menu item shape used by MainMenu and shared stack menus.
export interface MenuItem {
  label: string;
  value: string;
}

// --- Shared UI component props ---

export interface BoxPanelProps {
  children: React.ReactNode;
  title?: string;
  borderColor?: string;
}

export interface ConfirmPromptProps {
  message: string;
  defaultValue?: boolean;
  onConfirm: (value: boolean) => void;
}

export interface TableProps {
  headers: string[];
  rows: string[][];
  colWidths?: number[];
}
