/**
 * Type declarations for the state persistence module (state.js).
 */

export interface PersistedState {
  ecommerce_deployed: boolean;
  security_deployed: boolean;
  agenticai_deployed: boolean;
  region: string;
  security_region: string;
  agenticai_region: string;
  visited: Record<string, boolean>;
  last_session: string;
  pending_region_stack: 'ecommerce' | 'security' | 'agenticai' | null;
}

export function loadState(): PersistedState;
export function saveState(state: PersistedState): void;
export function deleteStateFile(): void;
