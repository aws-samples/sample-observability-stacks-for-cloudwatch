/**
 * Root App component for the CLI.
 * Manages screen navigation state, region prompting, exit handling,
 * and state persistence on unmount.
 */

import { useState, useEffect, useContext, useCallback } from 'react';
import { useApp, useInput, Box, Text } from 'ink';
import { StateProvider, StateContext } from './state-context.js';
import ScreenRouter from './screen-router.js';
import ErrorBoundary from './ErrorBoundary.js';
import Banner from './components/Banner.js';
import { SelectorInfoPanel } from './screens/MainMenu.js';
import { saveState } from './state.js';
import type { ScreenName } from './types.js';

// Keep raw mode active across screen transitions.
function RawModeKeepAlive() {
  useInput(() => {});
  return null;
}

/**
 * Inner app component that has access to StateContext.
 * Separated from App so it can useContext inside StateProvider.
 */
function AppInner() {
  const { exit } = useApp();
  const { state, initialized } = useContext(StateContext);
  const [screen, setScreen] = useState<ScreenName>('main_menu');
  const [featureIndex, setFeatureIndex] = useState<number>(0);

  // Handle exit screen
  useEffect(() => {
    if (screen === 'exit') {
      saveState(state);
      exit();
    }
  }, [screen, state, exit]);

  // Save state on unmount
  useEffect(() => {
    return () => {
      saveState(state);
    };
  }, [state]);

  const navigate = useCallback((nextScreen: ScreenName) => {
    setScreen(nextScreen);
  }, []);

  // While StateProvider is reconciling stack status with CloudFormation,
  // render the banner + info box + a checking line so the user sees
  // immediate feedback.
  if (!initialized) {
    return (
      <Box flexDirection="column">
        <Banner />
        <SelectorInfoPanel />
        <Text> </Text>
        <Text dimColor> Checking stack status...</Text>
      </Box>
    );
  }

  // Don't render router during exit
  if (screen === 'exit') {
    return (
      <Box padding={1}>
        <Text>Goodbye! Your progress has been saved.</Text>
      </Box>
    );
  }

  return (
    <ScreenRouter screen={screen} navigate={navigate} featureIndex={featureIndex} onSelectFeature={setFeatureIndex} />
  );
}

/**
 * Root App component. Wraps everything in StateProvider and ErrorBoundary.
 */
export default function App() {
  return (
    <StateProvider>
      <ErrorBoundary>
        <RawModeKeepAlive />
        <AppInner />
      </ErrorBoundary>
    </StateProvider>
  );
}
