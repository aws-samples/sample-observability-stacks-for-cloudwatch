/**
 * React error boundary for the CLI.
 * Catches unhandled render errors, persists application state,
 * and displays an error message in a red-bordered BoxPanel.
 */

import React from 'react';
import { Box, Text } from 'ink';
import BoxPanel from './components/BoxPanel.js';
import { saveState } from './state.js';
import { StateContext } from './state-context.js';
import type { AppState } from './types.js';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export default class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  static contextType = StateContext;
  declare context: React.ContextType<typeof StateContext>;

  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(_error: Error): void {
    try {
      const appState: AppState = this.context.state;
      saveState(appState);
    } catch {
      // Best-effort state save — swallow any persistence errors
    }
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <Box flexDirection="column" padding={1}>
          <BoxPanel title="Error" borderColor="red">
            <Text color="red">An unexpected error occurred:</Text>
            <Text color="red">{this.state.error.message}</Text>
          </BoxPanel>
          <Box marginTop={1}>
            <Text dimColor>State has been saved. Please restart the application.</Text>
          </Box>
        </Box>
      );
    }
    return this.props.children;
  }
}
