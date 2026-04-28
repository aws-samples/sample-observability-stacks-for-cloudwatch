/**
 * Per-stack configuration map.
 *
 * Centralizes metadata for each of the three stacks so that
 * shared screen components (FeatureExplorer, FeatureCard, Deploy, Teardown,
 * StackMenu, etc.) can be parameterized by a single config object per stack
 * instead of being copy-pasted.
 */

import type { ReactNode } from 'react';
import { Text } from 'ink';
import chalk from 'chalk';
import type { Feature } from './constants.js';
import {
  FEATURES,
  SECURITY_FEATURES,
  AGENTICAI_FEATURES,
  CDK_STACK_NAME,
  SECURITY_CDK_STACK_NAME,
  AGENTICAI_CDK_STACK_NAME,
} from './constants.js';
import * as aws from './aws.js';
import BoxPanel from './components/BoxPanel.js';
import type { ScreenName, AppState, MenuItem } from './types.js';

export type StackId = 'ecommerce' | 'security' | 'agenticai';

/** Keys in AppState that hold the region string for each stack. */
export type RegionKey = 'region' | 'security_region' | 'agenticai_region';

/** Keys in AppState that hold the deployed-boolean flag for each stack. */
export type DeployedKey = 'ecommerce_deployed' | 'security_deployed' | 'agenticai_deployed';

export interface FeatureExplorerConfig {
  features: readonly Feature[];
  backScreen: ScreenName;
  cardScreen: ScreenName;
  progressSuffix: string;
  allDoneMessage: string;
  selectPrompt: string;
  tableColWidths: number[];
}

export interface TeardownConfig {
  cdkStackName: string;
  regionKey: RegionKey;
  /** Flag flipped to false by the shared teardown screen after successful delete. */
  deployedKey: DeployedKey;
  /** Fallback region when state[regionKey] is undefined. */
  defaultRegion: string;
  confirmTitle: string;
  confirmHeadline: string;
  /** Two dim lines describing what will be removed. */
  resourceDescription: [string, string];
  /** Optional extra JSX rendered at the bottom of the confirm panel. */
  extraConfirmContent?: ReactNode;
  confirmMessage: string;
  doneBackLabel: string;
  errorBackLabel: string;
  routes: {
    cancel: ScreenName;
    doneBack: ScreenName;
    errorBack: ScreenName;
  };
  /**
   * Optional stack-specific post-delete side effect (beyond flipping deployedKey).
   * Used by ecommerce to also reset the state file + visited flags.
   */
  onDeleteSuccess?: (ctx: { state: AppState; updateState: (patch: Partial<AppState>) => void }) => void;
}

export interface StackMenuConfig {
  /** Info panel rendered at the top of the stack menu screen. */
  renderInfoPanel: (state: AppState) => ReactNode;
  /** Menu options shown in the stack menu (the "← Back to Stack Selection" item is appended by the shared screen). */
  getOptions: (state: AppState) => MenuItem[];
  /** Label for the "Back to Stack Selection" item. */
  backLabel: string;
}

export interface FeatureCardConfig {
  features: readonly Feature[];
  regionKey: RegionKey;
  explorerScreen: ScreenName;
  backLabel: string;
  /**
   * Resolve a URL template for a feature (primary urlTemplate + extraLinks).
   * Defaults to simple `{region}` substitution. Agenticai overrides to also
   * substitute `{runtimeId}`, `{runtimeName}`, `{accountId}`, `{stackName}`.
   */
  resolveUrl?: (template: string, region: string) => string;
}

export interface StackConfig {
  id: StackId;
  cdkStackName: string;
  regionKey: RegionKey;
  deployedKey: DeployedKey;
  featureExplorer: FeatureExplorerConfig;
  featureCard: FeatureCardConfig;
  teardown: TeardownConfig;
  menu: StackMenuConfig;
}

/* ---------- Post-delete side effects ---------- */

const ECOMMERCE_KEYS = FEATURES.map((f) => f.key);
const SECURITY_KEYS = SECURITY_FEATURES.map((f) => f.key);
const AGENTICAI_KEYS = AGENTICAI_FEATURES.map((f) => f.key);

/** Reset visited flags for a specific set of feature keys. */
function resetVisitedFor(state: AppState, keys: string[]): Record<string, boolean> {
  const visited = { ...state.visited };
  for (const k of keys) visited[k] = false;
  return visited;
}

const ecommerceOnDeleteSuccess: TeardownConfig['onDeleteSuccess'] = ({ state, updateState }) => {
  updateState({ visited: resetVisitedFor(state, ECOMMERCE_KEYS), region: '' });
};

const securityOnDeleteSuccess: TeardownConfig['onDeleteSuccess'] = ({ state, updateState }) => {
  updateState({ visited: resetVisitedFor(state, SECURITY_KEYS), security_region: '' });
};

const agenticaiOnDeleteSuccess: TeardownConfig['onDeleteSuccess'] = ({ state, updateState }) => {
  updateState({ visited: resetVisitedFor(state, AGENTICAI_KEYS), agenticai_region: '' });
};

/* ---------- AgenticAI's X-Ray warning ---------- */

const agenticaiXrayWarning: ReactNode = (
  <>
    <Text> </Text>
    <Text color="yellow"> Note: X-Ray Transaction Search is not disabled by this deletion.</Text>
    <Text color="yellow"> If you no longer need it, manually disable it in the CloudWatch console</Text>
    <Text color="yellow"> to avoid ongoing costs.</Text>
  </>
);

/* ---------- Info Panels ---------- */

function EcommerceInfoPanel({ state }: { state: AppState }) {
  const regionDisplay = state.region || 'Not set';
  const statusLabel = state.ecommerce_deployed ? 'Deployed' : 'Not Deployed';
  const statusColored = state.ecommerce_deployed ? chalk.green(statusLabel) : chalk.dim(statusLabel);
  return (
    <BoxPanel title={chalk.bold.cyan('Ecommerce Stack')} borderColor="cyan">
      <Text> A simulated e-commerce marketplace with 6 microservices (Users, Auth, Orders, Payments,</Text>
      <Text> Search, Audit) generating logs and metrics. After deployment, you can</Text>
      <Text> trigger 3 simulation phases — from normal traffic to service degradation — to see how</Text>
      <Text> CloudWatch helps you monitor and troubleshoot.</Text>
      <Text> </Text>
      <Text bold color="cyan">
        {' '}
        Features you'll explore:
      </Text>
      <Text> </Text>
      {(() => {
        const rows = [
          ['Log Groups', 'Centralized log storage'],
          ['Log Insights', 'Log query and analysis'],
          ['Live Tail', 'Real-time log streaming'],
          ['Contributor Insights', 'Top contributor analysis'],
          ['Alarms', 'Metric threshold alerts'],
          ['CloudTrail', 'API activity audit trail'],
          ['Dashboard', 'Unified metrics overview'],
        ];
        const nameWidth = Math.max(...rows.map(([n]) => n.length));
        return rows.map(([name, desc]) => (
          <Text key={name}>
            {' '}
            •{' '}
            <Text bold color="magenta">
              {name.padEnd(nameWidth)}
            </Text>
            {'    '}
            {desc}
          </Text>
        ));
      })()}
      <Text> </Text>
      <Text>
        {' '}
        Region: <Text bold>{regionDisplay}</Text>
      </Text>
      <Text> Status: {statusColored}</Text>
    </BoxPanel>
  );
}

function SecurityInfoPanel({ state }: { state: AppState }) {
  const region = state.security_region;
  return (
    <BoxPanel title={chalk.bold.cyan('SecurityOps Stack')} borderColor="cyan">
      <Text> A security simulation environment with network scanning and API monitoring.</Text>
      <Text> VPC flow logs and CloudTrail logs are generated by the application and captured by CloudWatch.</Text>
      <Text> Explore different features below using the Feature Explorer. There are also simulation</Text>
      <Text> phases which help you interact with the environment and observe how CloudWatch</Text>
      <Text> surfaces security telemetry.</Text>
      <Text> </Text>
      <Text bold color="cyan">
        {' '}
        Features you'll explore:
      </Text>
      <Text> </Text>
      {(() => {
        const rows = [
          ['Log Groups', 'Centralized log storage'],
          ['Live Tail', 'Real-time security log streaming'],
          ['CloudTrail', 'Security API activity audit trail'],
          ['CloudWatch Pipelines', 'Log transformation and delivery'],
          ['S3 Integration', 'Log storage and export'],
          ['Network Monitoring', 'Network synthetic probes'],
          ['Alarms', 'Security metric threshold alerts'],
          ['Log Insights', 'Security log query and analysis'],
          ['Dashboard', 'Security metrics overview'],
        ];
        const nameWidth = Math.max(...rows.map(([n]) => n.length));
        return rows.map(([name, desc]) => (
          <Text key={name}>
            {' '}
            •{' '}
            <Text bold color="magenta">
              {name.padEnd(nameWidth)}
            </Text>
            {'    '}
            {desc}
          </Text>
        ));
      })()}
      <Text> </Text>
      <Text>
        {' '}
        Region: <Text bold>{region || 'Not set'}</Text>
      </Text>
      <Text> Status: {state.security_deployed ? chalk.green('Deployed') : chalk.dim('Not deployed')}</Text>
    </BoxPanel>
  );
}

function AgenticaiInfoPanel({ state }: { state: AppState }) {
  const region = state.agenticai_region;
  return (
    <BoxPanel title={chalk.bold.cyan('AgenticAI Stack')} borderColor="cyan">
      <Text> This sample application demonstrates Bedrock AgentCore and GenAI CloudWatch observability.</Text>
      <Text> A sample AWS Support Agent is deployed, powered by AgentCore — a graph-based Strands agent</Text>
      <Text> that classifies queries as general or AWS-specific and routes to sub-agents.</Text>
      <Text> The AWS agent includes a stub FAQ tool with generic answers. Powered by Amazon Nova 2 Lite.</Text>
      <Text> </Text>
      <Text> The AWS Support Agent is for demo only — not for production use or real AWS advice.</Text>
      <Text> Invoke via the Invoke Agent CLI option or AgentCore Sandbox. Invoke minimally —</Text>
      <Text> this stack causes ongoing costs. Delete the stack after usage.</Text>
      <Text> </Text>
      <Text bold color="cyan">
        {' '}
        Features you'll explore:
      </Text>
      <Text> </Text>
      {(() => {
        const rows = [
          ['Log Groups', 'Agent runtime log storage'],
          ['Live Tail', 'Real-time agent log streaming'],
          ['AgentCore Console', 'Agent details and testing sandbox'],
          ['GenAI Observability', 'Agent traces, tokens, and latency'],
          ['Application Signals & Tracing', 'X-Ray traces and service map'],
          ['Log Insights', 'Agent log query and analysis'],
          ['Alarms', 'Agent metric threshold alerts'],
          ['Dashboard', 'Agent metrics overview'],
          ['Synthetic Canary', 'Automated agent health checks'],
          ['Online Evaluation', 'Continuous agent quality assessment'],
        ];
        const nameWidth = Math.max(...rows.map(([n]) => n.length));
        return rows.map(([name, desc]) => (
          <Text key={name}>
            {' '}
            •{' '}
            <Text bold color="magenta">
              {name.padEnd(nameWidth)}
            </Text>
            {'    '}
            {desc}
          </Text>
        ));
      })()}
      <Text> </Text>
      <Text>
        {' '}
        Region: <Text bold>{region || 'Not set'}</Text>
      </Text>
      <Text> Status: {state.agenticai_deployed ? chalk.green('Deployed') : chalk.dim('Not deployed')}</Text>
    </BoxPanel>
  );
}

/* ---------- Menu option builders ---------- */

function getEcommerceOptions(state: AppState): MenuItem[] {
  const opts: MenuItem[] = [];
  if (state.ecommerce_deployed) {
    const visitedCount = Object.values(state.visited).filter(Boolean).length;
    const total = FEATURES.length;
    if (visitedCount === 0) opts.push({ label: 'Start Guided Tour', value: 'feature_explorer' });
    else if (visitedCount < total) opts.push({ label: 'Resume Guided Tour', value: 'feature_explorer' });
    else opts.push({ label: 'Explore CloudWatch Features', value: 'feature_explorer' });
    opts.push({ label: 'Start Simulation Phase', value: 'phase_injection' });
    opts.push({ label: 'Set Up Alarm Notifications', value: 'alarm_notification' });
    opts.push({ label: 'Teardown & Cleanup', value: 'teardown' });
  } else {
    opts.push({ label: 'Deploy Ecommerce Stack', value: 'deploy' });
  }
  return opts;
}

function getSecurityOptions(state: AppState): MenuItem[] {
  const opts: MenuItem[] = [];
  if (state.security_deployed) {
    opts.push({ label: 'Feature Explorer', value: 'security_feature_explorer' });
    opts.push({ label: 'Start Simulation Phase', value: 'security_phase_injection' });
    opts.push({ label: 'Teardown', value: 'security_teardown' });
  } else {
    opts.push({ label: 'Deploy SecurityOps Stack', value: 'security_deploy' });
  }
  return opts;
}

function getAgenticaiOptions(state: AppState): MenuItem[] {
  const opts: MenuItem[] = [];
  if (state.agenticai_deployed) {
    opts.push({ label: 'Feature Explorer', value: 'agenticai_feature_explorer' });
    opts.push({ label: 'Invoke Agent', value: 'agenticai_invoke_agent' });
    opts.push({ label: 'Teardown', value: 'agenticai_teardown' });
  } else {
    opts.push({ label: 'Deploy AgenticAI Stack', value: 'agenticai_deploy' });
  }
  return opts;
}

/* ---------- AgenticAI URL template resolver (with runtime-info cache) ---------- */

type AgenticaiRuntimeInfo = { runtimeId: string | null; runtimeName: string; accountId: string | null };
const agenticaiRuntimeCache = new Map<string, AgenticaiRuntimeInfo>();

function getAgenticaiRuntimeInfoCached(region: string): AgenticaiRuntimeInfo {
  let v = agenticaiRuntimeCache.get(region);
  if (!v) {
    v = aws.getAgenticaiRuntimeInfo(region) as AgenticaiRuntimeInfo;
    agenticaiRuntimeCache.set(region, v);
  }
  return v;
}

function resolveAgenticaiUrl(template: string, region: string): string {
  const info = getAgenticaiRuntimeInfoCached(region);
  const stackUnderscore = AGENTICAI_CDK_STACK_NAME.replace(/-/g, '_');
  return template
    .replace(/\{region\}/g, region)
    .replace(/\{runtimeName\}/g, info.runtimeName)
    .replace(/\{runtimeId\}/g, info.runtimeId || '')
    .replace(/\{accountId\}/g, info.accountId || '')
    .replace(/\{stackName\}/g, stackUnderscore);
}

/* ---------- The registry ---------- */

export const STACKS: Record<StackId, StackConfig> = {
  ecommerce: {
    id: 'ecommerce',
    cdkStackName: CDK_STACK_NAME,
    regionKey: 'region',
    deployedKey: 'ecommerce_deployed',
    featureExplorer: {
      features: FEATURES,
      backScreen: 'ecommerce_menu' as ScreenName,
      cardScreen: 'feature_card' as ScreenName,
      progressSuffix: ' features explored',
      allDoneMessage: '[✓] All features explored! Great job!',
      selectPrompt: '  Select a feature to explore:',
      tableColWidths: [6, 25, 10],
    },
    featureCard: {
      features: FEATURES,
      regionKey: 'region',
      explorerScreen: 'feature_explorer' as ScreenName,
      backLabel: '← Back to Feature Explorer',
    },
    teardown: {
      cdkStackName: CDK_STACK_NAME,
      regionKey: 'region',
      deployedKey: 'ecommerce_deployed',
      defaultRegion: 'us-east-1',
      confirmTitle: 'Teardown & Cleanup',
      confirmHeadline: 'This will permanently delete all Ecommerce resources.',
      resourceDescription: [
        'This action cannot be undone. All deployed resources,',
        'log groups, dashboards, and alarms will be removed.',
      ],
      confirmMessage: 'Are you sure you want to tear down the Ecommerce stack?',
      doneBackLabel: '← Back to Main Menu',
      errorBackLabel: '← Back to Ecommerce Menu',
      routes: {
        cancel: 'ecommerce_menu' as ScreenName,
        doneBack: 'main_menu' as ScreenName,
        errorBack: 'ecommerce_menu' as ScreenName,
      },
      onDeleteSuccess: ecommerceOnDeleteSuccess,
    },
    menu: {
      renderInfoPanel: (state) => <EcommerceInfoPanel state={state} />,
      getOptions: getEcommerceOptions,
      backLabel: '← Back to Stack Selection',
    },
  },
  security: {
    id: 'security',
    cdkStackName: SECURITY_CDK_STACK_NAME,
    regionKey: 'security_region',
    deployedKey: 'security_deployed',
    featureExplorer: {
      features: SECURITY_FEATURES,
      backScreen: 'security_menu' as ScreenName,
      cardScreen: 'security_feature_card' as ScreenName,
      progressSuffix: ' SecurityOps features explored',
      allDoneMessage: '[✓] All SecurityOps features explored! Great job!',
      selectPrompt: '  Select a SecurityOps feature to explore:',
      tableColWidths: [6, 30, 10],
    },
    featureCard: {
      features: SECURITY_FEATURES,
      regionKey: 'security_region',
      explorerScreen: 'security_feature_explorer' as ScreenName,
      backLabel: '← Back to Security Feature Explorer',
    },
    teardown: {
      cdkStackName: SECURITY_CDK_STACK_NAME,
      regionKey: 'security_region',
      deployedKey: 'security_deployed',
      defaultRegion: 'us-east-1',
      confirmTitle: 'SecurityOps Teardown & Cleanup',
      confirmHeadline: 'This will permanently delete all SecurityOps resources.',
      resourceDescription: [
        'This action cannot be undone. All deployed resources,',
        'log groups, CloudTrail trails, and VPCs will be removed.',
      ],
      confirmMessage: 'Are you sure you want to tear down the SecurityOps stack?',
      doneBackLabel: '← Back to Main Menu',
      errorBackLabel: '← Back to Security Menu',
      routes: {
        cancel: 'security_menu' as ScreenName,
        doneBack: 'main_menu' as ScreenName,
        errorBack: 'security_menu' as ScreenName,
      },
      onDeleteSuccess: securityOnDeleteSuccess,
    },
    menu: {
      renderInfoPanel: (state) => <SecurityInfoPanel state={state} />,
      getOptions: getSecurityOptions,
      backLabel: '← Back to Stack Selection',
    },
  },
  agenticai: {
    id: 'agenticai',
    cdkStackName: AGENTICAI_CDK_STACK_NAME,
    regionKey: 'agenticai_region',
    deployedKey: 'agenticai_deployed',
    featureExplorer: {
      features: AGENTICAI_FEATURES,
      backScreen: 'agenticai_menu' as ScreenName,
      cardScreen: 'agenticai_feature_card' as ScreenName,
      progressSuffix: ' AgenticAI features explored',
      allDoneMessage: '[✓] All AgenticAI features explored! Great job!',
      selectPrompt: '  Select an AgenticAI feature to explore:',
      tableColWidths: [6, 34, 10],
    },
    featureCard: {
      features: AGENTICAI_FEATURES,
      regionKey: 'agenticai_region',
      explorerScreen: 'agenticai_feature_explorer' as ScreenName,
      backLabel: '← Back to AgenticAI Feature Explorer',
      resolveUrl: resolveAgenticaiUrl,
    },
    teardown: {
      cdkStackName: AGENTICAI_CDK_STACK_NAME,
      regionKey: 'agenticai_region',
      deployedKey: 'agenticai_deployed',
      defaultRegion: 'us-east-1',
      confirmTitle: 'AgenticAI Teardown & Cleanup',
      confirmHeadline: 'This will permanently delete all AgenticAI resources.',
      resourceDescription: [
        'This action cannot be undone. All deployed resources,',
        'agent runtime, ECR repository, and CodeBuild project will be removed.',
      ],
      extraConfirmContent: agenticaiXrayWarning,
      confirmMessage: 'Are you sure you want to tear down the AgenticAI stack?',
      doneBackLabel: '← Back to Main Menu',
      errorBackLabel: '← Back to AgenticAI Menu',
      routes: {
        cancel: 'agenticai_menu' as ScreenName,
        doneBack: 'main_menu' as ScreenName,
        errorBack: 'agenticai_menu' as ScreenName,
      },
      onDeleteSuccess: agenticaiOnDeleteSuccess,
    },
    menu: {
      renderInfoPanel: (state) => <AgenticaiInfoPanel state={state} />,
      getOptions: getAgenticaiOptions,
      backLabel: '← Back to Stack Selection',
    },
  },
};
