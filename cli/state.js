/**
 * State persistence for the CLI.
 * Load, save, and delete the local JSON state file.
 */

import fs from 'fs';
import { FEATURES, SECURITY_FEATURES, AGENTICAI_FEATURES, STATE_FILE } from './constants.js';

const FEATURE_KEYS = FEATURES.map((f) => f.key);
const SECURITY_FEATURE_KEYS = SECURITY_FEATURES.map((f) => f.key);
const AGENTICAI_FEATURE_KEYS = AGENTICAI_FEATURES.map((f) => f.key);
const ALL_FEATURE_KEYS = [...FEATURE_KEYS, ...SECURITY_FEATURE_KEYS, ...AGENTICAI_FEATURE_KEYS];

function defaultVisited() {
  return Object.fromEntries(ALL_FEATURE_KEYS.map((k) => [k, false]));
}

function defaultState() {
  return {
    ecommerce_deployed: false,
    security_deployed: false,
    agenticai_deployed: false,
    region: '',
    security_region: '',
    agenticai_region: '',
    visited: defaultVisited(),
    last_session: '',
    pending_region_stack: null,
  };
}

export function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, 'utf-8');
    const data = JSON.parse(raw);

    const ecommerce_deployed =
      typeof data.ecommerce_deployed === 'boolean' ? data.ecommerce_deployed : data.deployment_status === 'deployed';

    const security_deployed = typeof data.security_deployed === 'boolean' ? data.security_deployed : false;

    const agenticai_deployed = typeof data.agenticai_deployed === 'boolean' ? data.agenticai_deployed : false;

    const savedVisited = data.visited || {};
    const visited = defaultVisited();
    for (const key of ALL_FEATURE_KEYS) {
      if (key in savedVisited) visited[key] = Boolean(savedVisited[key]);
    }

    return {
      ecommerce_deployed,
      security_deployed,
      agenticai_deployed,
      region: data.region || '',
      security_region: data.security_region || '',
      agenticai_region: data.agenticai_region || '',
      visited,
      last_session: data.last_session || '',
      // Transient — never trusted from disk. Always starts null per session.
      pending_region_stack: null,
    };
  } catch {
    return defaultState();
  }
}

export function saveState(state) {
  // Persist everything except the transient `pending_region_stack`.
  const data = {
    ecommerce_deployed: Boolean(state.ecommerce_deployed),
    security_deployed: Boolean(state.security_deployed),
    agenticai_deployed: Boolean(state.agenticai_deployed),
    region: state.region || '',
    security_region: state.security_region || '',
    agenticai_region: state.agenticai_region || '',
    visited: state.visited,
    last_session: new Date().toISOString(),
  };
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(data, null, 4));
  } catch (e) {
    process.stderr.write(`⚠ Warning: Could not write state file: ${e.message}\n`);
  }
}

export function deleteStateFile() {
  try {
    fs.unlinkSync(STATE_FILE);
  } catch {
    // file doesn't exist
  }
}
