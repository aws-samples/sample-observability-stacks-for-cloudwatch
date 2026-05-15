/**
 * React context and provider for application state management.
 * Wraps the existing file-based persistence from state.js with
 * React state so components re-render on updates.
 *
 * Stack status is reconciled ONCE at app startup against live CloudFormation.
 * Mid-session, state is kept fresh by Deploy/Teardown side-effect writes.
 */

import React, { createContext, useState, useEffect, useCallback, useRef } from 'react';
import { loadState, saveState } from './state.js';
import { CDK_STACK_NAME, SECURITY_CDK_STACK_NAME, AGENTICAI_CDK_STACK_NAME } from './constants.js';
import * as aws from './aws.js';
import type { AppState } from './types.js';

export interface StateContextValue {
  state: AppState;
  updateState: (partial: Partial<AppState>) => void;
  initialized: boolean;
}

const defaultState: AppState = {
  ecommerce_deployed: false,
  security_deployed: false,
  agenticai_deployed: false,
  region: '',
  security_region: '',
  agenticai_region: '',
  visited: {},
  last_session: '',
  pending_region_stack: null,
};

export const StateContext = createContext<StateContextValue>({
  state: defaultState,
  updateState: () => {},
  initialized: false,
});

/** True iff status string indicates a live, usable stack. */
function isLiveStatus(status: string | null): boolean {
  return status === 'CREATE_COMPLETE' || status === 'UPDATE_COMPLETE';
}

export function StateProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState>(defaultState);
  const initialized = useRef(false);
  const [isInitialized, setIsInitialized] = useState(false);

  // Load persisted state on mount, then reconcile all three stacks' deployed
  // booleans against live CloudFormation status. This is the ONLY automatic
  // AWS check — mid-session, state is kept fresh by Deploy/Teardown side-effect
  // writes. Out-of-band console changes are picked up on the next CLI launch.
  useEffect(() => {
    const loaded = loadState() as AppState;

    // Ecommerce — persisted region → us-east-1.
    const ecomRegion = loaded.region || 'us-east-1';
    if (ecomRegion) {
      const cfnStatus = aws.getStackStatus(CDK_STACK_NAME, ecomRegion) as string | null;
      if (isLiveStatus(cfnStatus)) {
        loaded.region = ecomRegion;
        loaded.ecommerce_deployed = true;
      } else {
        loaded.region = '';
        loaded.ecommerce_deployed = false;
      }
    } else {
      loaded.ecommerce_deployed = false;
    }

    // SecurityOps — persisted region → us-east-1.
    const secRegion = loaded.security_region || 'us-east-1';
    if (secRegion) {
      const secStatus = aws.getStackStatus(SECURITY_CDK_STACK_NAME, secRegion) as string | null;
      if (isLiveStatus(secStatus)) {
        loaded.security_region = secRegion;
        loaded.security_deployed = true;
      } else {
        loaded.security_region = '';
        loaded.security_deployed = false;
      }
    } else {
      loaded.security_deployed = false;
    }

    // AgenticAI — persisted region → us-east-1.
    const agenticaiRegion = loaded.agenticai_region || 'us-east-1';
    if (agenticaiRegion) {
      const agenticaiStatus = aws.getStackStatus(AGENTICAI_CDK_STACK_NAME, agenticaiRegion) as string | null;
      if (isLiveStatus(agenticaiStatus)) {
        loaded.agenticai_region = agenticaiRegion;
        loaded.agenticai_deployed = true;
      } else {
        loaded.agenticai_region = '';
        loaded.agenticai_deployed = false;
      }
    } else {
      loaded.agenticai_deployed = false;
    }

    setState(loaded);
    saveState(loaded);
    initialized.current = true;
    setIsInitialized(true);
  }, []);

  const updateState = useCallback((partial: Partial<AppState>) => {
    setState((prev) => {
      const next = { ...prev, ...partial };
      saveState(next);
      return next;
    });
  }, []);

  return (
    <StateContext.Provider value={{ state, updateState, initialized: isInitialized }}>{children}</StateContext.Provider>
  );
}
