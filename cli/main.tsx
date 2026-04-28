#!/usr/bin/env node

/**
 * Entry point for the interactive CLI (React/Ink).
 * Mounts the root <App /> component via Ink's render(), sets up SIGINT
 * handling for graceful state persistence, and catches top-level errors.
 */

import { render } from 'ink';
import App from './App.js';
import { loadState, saveState } from './state.js';

// Keep a reference to the current state for the SIGINT handler.
// loadState() is called here so the handler always has the latest persisted
// snapshot even if the React tree hasn't mounted yet.
const lastKnownState = loadState();

// --- SIGINT handler (Ctrl+C) ---
// Save state, print a farewell message, and exit with code 130 (128 + SIGINT signal number).
process.on('SIGINT', () => {
  try {
    saveState(lastKnownState);
  } catch {
    /* best effort */
  }
  console.log('\n\n  Goodbye! Your progress has been saved.');
  console.log('  To resume your session, run: ./deploy.sh\n');
  process.exit(130);
});

// --- Mount the React/Ink application ---
const app = render(<App />);

app.waitUntilExit().catch((err: unknown) => {
  // Top-level error handler.
  try {
    saveState(lastKnownState);
  } catch {
    /* best effort */
  }

  if (err instanceof Error) {
    console.error(err);
  }

  process.exit(1);
});
