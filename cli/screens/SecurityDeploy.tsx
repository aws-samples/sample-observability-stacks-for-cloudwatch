/**
 * SecurityDeploy screen — orchestrates SecurityOps CDK stack deployment with progress display.
 * Deploys SecurityOpsSampleApplication in the user-selected region.
 *
 * Multi-phase local state: bootstrap → deploying → done → failed
 * Uses useEffect for CDK bootstrap check, deploy initiation, and polling.
 */

import { useState, useEffect, useRef, useContext } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import Spinner from 'ink-spinner';
import chalk from 'chalk';
import * as aws from '../aws.js';
import { SECURITY_CDK_STACK_NAME, POLL_INTERVAL } from '../constants.js';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import { getFriendlyLabel, generateCfnLink } from '../links.js';
import type { ScreenProps } from '../types.js';
import type { CdkProcess } from '../aws.js';
import CyanItem from '../components/CyanItem.js';

type DeployPhase = 'bootstrap' | 'deploying' | 'done' | 'failed';

interface DeployState {
  phase: DeployPhase;
  progress: number;
  activity: string;
  errorMessage: string;
  errorTitle: string;
  errorTip: string;
}

const CDK_TOTAL = 60;

const FAIL_STATUSES = [
  'CREATE_FAILED',
  'ROLLBACK_IN_PROGRESS',
  'ROLLBACK_COMPLETE',
  'DELETE_IN_PROGRESS',
  'UPDATE_ROLLBACK_IN_PROGRESS',
  'UPDATE_ROLLBACK_COMPLETE',
];

function formatProgress(done: number, total: number, activity: string): string {
  const pct = Math.round((done / total) * 100);
  const barLen = 30;
  const filled = Math.round((done / total) * barLen);
  const bar = '█'.repeat(filled) + '░'.repeat(barLen - filled);
  return `SecurityOps Stack ${bar} ${done}/${total} (${pct}%) ${activity}`;
}

function getFailureReason(region: string): string {
  const events = aws.getStackEvents(SECURITY_CDK_STACK_NAME, region);
  for (const e of events) {
    if (e.status === 'CREATE_FAILED') {
      return `Resource ${e.logical_id || 'unknown'} failed to create`;
    }
  }
  return 'Unknown reason';
}

const retryItems = [
  { label: 'Retry Deployment', value: 'security_deploy' as const },
  { label: '← Back', value: 'main_menu' as const },
];

export default function SecurityDeploy({ navigate }: ScreenProps) {
  const { state, updateState } = useContext(StateContext);
  const REGION = state.security_region || 'us-east-1';

  const [deploy, setDeploy] = useState<DeployState>({
    phase: 'bootstrap',
    progress: 0,
    activity: 'Waiting for stack creation...',
    errorMessage: '',
    errorTitle: 'Error',
    errorTip: '',
  });

  const cdkProcessRef = useRef<CdkProcess | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const consecutiveFailuresRef = useRef(0);
  const stackDetectedRef = useRef(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef(POLL_INTERVAL);

  // Cleanup CDK process and polling on unmount
  useEffect(() => {
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
      try {
        cdkProcessRef.current?.kill();
      } catch {
        /* already dead */
      }
    };
  }, []);

  // Phase: bootstrap — check CDK bootstrap and start deploy
  useEffect(() => {
    if (deploy.phase !== 'bootstrap') return;

    const [bootstrapOk, bootstrapMsg] = aws.ensureCdkBootstrap(REGION) as [boolean, string];
    if (!bootstrapOk) {
      setDeploy((prev) => ({
        ...prev,
        phase: 'failed',
        errorTitle: 'Bootstrap Error',
        errorMessage: `CDK bootstrap failed for ${REGION}\n\n${bootstrapMsg}`,
        errorTip: `Tip: Try running manually:\n  cdk bootstrap aws://<ACCOUNT_ID>/${REGION}`,
      }));
      return;
    }

    const [ok, errMsg, cdkProcess] = aws.startSecurityDeploy(REGION) as [boolean, string, CdkProcess | null];
    if (!ok) {
      setDeploy((prev) => ({
        ...prev,
        phase: 'failed',
        errorTitle: 'Deployment Error',
        errorMessage: `CDK deploy failed to start\n\n${errMsg}`,
        errorTip: 'Tip: Make sure CDK CLI is installed and npm dependencies are present.',
      }));
      return;
    }

    cdkProcessRef.current = cdkProcess;
    setDeploy((prev) => ({
      ...prev,
      phase: 'deploying',
      activity: 'Waiting for stack creation...',
    }));
  }, [deploy.phase, REGION]);

  // Phase: deploying — poll stack events on an interval
  useEffect(() => {
    if (deploy.phase !== 'deploying') return;

    let localDone = deploy.progress;
    let localActivity = deploy.activity;

    const poll = () => {
      tickRef.current++;

      // Check if CDK process died unexpectedly
      const proc = cdkProcessRef.current;
      if (proc && proc.exitCode !== null && !stackDetectedRef.current) {
        const output = proc._output ? proc._output() : '';
        const lastLines = output.trim().split('\n').slice(-10).join('\n') || 'No output';
        if (pollingRef.current) clearInterval(pollingRef.current);
        setDeploy((prev) => ({
          ...prev,
          phase: 'failed',
          errorTitle: 'Deployment Failed',
          errorMessage: `CDK deploy exited with code ${proc.exitCode}\n\n${lastLines}`,
          errorTip: '',
        }));
        return;
      }

      if (tickRef.current < POLL_INTERVAL) {
        setDeploy((prev) => ({
          ...prev,
          progress: Math.min(localDone, CDK_TOTAL),
          activity: localActivity,
        }));
        return;
      }

      tickRef.current = 0;

      // Detect stack
      if (!stackDetectedRef.current) {
        const stackStatus = aws.getStackStatus(SECURITY_CDK_STACK_NAME, REGION);
        if (stackStatus) {
          stackDetectedRef.current = true;
          localActivity = 'Creating resources...';
        }
      }

      if (!stackDetectedRef.current) {
        setDeploy((prev) => ({ ...prev, activity: localActivity }));
        return;
      }

      // Poll events
      const events = aws.getStackEvents(SECURITY_CDK_STACK_NAME, REGION);
      if (events.length) {
        consecutiveFailuresRef.current = 0;
        for (const event of events) {
          if (!event.event_id || seenEventIdsRef.current.has(event.event_id)) continue;
          seenEventIdsRef.current.add(event.event_id);
          if (event.logical_id === SECURITY_CDK_STACK_NAME) continue;
          const label = getFriendlyLabel(event.resource_type, event.logical_id);
          if (!label) continue;
          if (event.status.endsWith('COMPLETE')) localDone++;
          else if (event.status.endsWith('IN_PROGRESS')) localActivity = label;
        }
      } else {
        consecutiveFailuresRef.current++;
      }

      // Check stack status
      const stackStatus = aws.getStackStatus(SECURITY_CDK_STACK_NAME, REGION);

      if (['CREATE_COMPLETE', 'UPDATE_COMPLETE'].includes(stackStatus as string)) {
        localDone = CDK_TOTAL;
        try {
          cdkProcessRef.current?.kill();
        } catch {
          /* already dead */
        }
        updateState({ security_deployed: true });
        if (pollingRef.current) clearInterval(pollingRef.current);
        setDeploy((prev) => ({
          ...prev,
          phase: 'done',
          progress: CDK_TOTAL,
          activity: 'Complete',
        }));
        return;
      }

      if (FAIL_STATUSES.includes(stackStatus as string)) {
        const reason = getFailureReason(REGION);
        try {
          cdkProcessRef.current?.kill();
        } catch {
          /* already dead */
        }
        if (pollingRef.current) clearInterval(pollingRef.current);
        setDeploy((prev) => ({
          ...prev,
          phase: 'failed',
          errorTitle: 'Deployment Failed',
          errorMessage: `Deployment failed (status: ${stackStatus})\n\nReason: ${reason}`,
          errorTip: '',
        }));
        return;
      }

      if (stackStatus === null) {
        consecutiveFailuresRef.current++;
      }

      // Too many consecutive failures — lost contact
      if (consecutiveFailuresRef.current >= 5) {
        try {
          cdkProcessRef.current?.kill();
        } catch {
          /* already dead */
        }
        if (pollingRef.current) clearInterval(pollingRef.current);
        setDeploy((prev) => ({
          ...prev,
          phase: 'failed',
          errorTitle: 'Connection Error',
          errorMessage:
            'Lost contact with the deployment stack.\n\n' +
            'Failed to poll stack events after multiple attempts.\n' +
            'The deployment may still be running in the background.',
          errorTip: `Check status manually:\n  aws cloudformation describe-stacks --stack-name ${SECURITY_CDK_STACK_NAME} --region ${REGION}`,
        }));
        return;
      }

      setDeploy((prev) => ({
        ...prev,
        progress: Math.min(localDone, CDK_TOTAL),
        activity: localActivity,
      }));
    };

    pollingRef.current = setInterval(poll, 1000);

    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current);
    };
  }, [deploy.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Render ---

  // Bootstrap phase
  if (deploy.phase === 'bootstrap') {
    return (
      <Box flexDirection="column">
        <Banner />
        <Box>
          <Text color="yellow" bold>
            {' '}
            <Spinner type="dots" /> Checking CDK bootstrap status...
          </Text>
        </Box>
      </Box>
    );
  }

  // Deploying phase
  if (deploy.phase === 'deploying') {
    const cfnLink = generateCfnLink(REGION, SECURITY_CDK_STACK_NAME);
    const progressText = formatProgress(deploy.progress, CDK_TOTAL, deploy.activity);

    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel borderColor="cyan">
          <Text bold color="cyan">
            {' '}
            SecurityOps Stack
          </Text>
          <Text> </Text>
          <Text> A security simulation environment with network scanning and API monitoring.</Text>
          <Text> VPC flow logs and CloudTrail logs are generated and captured by CloudWatch.</Text>
          <Text> Multiple simulation phases let you interact with the environment and observe how</Text>
          <Text> CloudWatch surfaces security telemetry.</Text>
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
          <Text dimColor> Deployment takes ~5 mins.</Text>
        </BoxPanel>
        <Text> </Text>
        <Text bold color="cyan">
          {' '}
          Deployment Progress
        </Text>
        <Text dimColor> Wait for ~5-10 mins for the stack to get deployed.</Text>
        <Text dimColor> View in console:</Text>
        <Text color="cyanBright"> {cfnLink}</Text>
        <Text> </Text>
        <Box>
          <Text> ⠿ {progressText}</Text>
        </Box>
      </Box>
    );
  }

  // Done phase
  if (deploy.phase === 'done') {
    return (
      <Box flexDirection="column">
        <Banner />
        <Text bold color="green">
          {' '}
          [✓] SecurityOps deployment complete! <Text dimColor>({CDK_TOTAL} resources)</Text>
        </Text>
        <Text> </Text>
        <SelectInput
          items={[
            { label: 'Go to SecurityOps Menu →', value: 'security_menu' as const },
            { label: '← Back', value: 'main_menu' as const },
          ]}
          onSelect={(item) => navigate(item.value)}
          itemComponent={CyanItem}
        />
      </Box>
    );
  }

  // Failed phase
  return (
    <Box flexDirection="column">
      <Banner />
      <BoxPanel title={chalk.bold.red(deploy.errorTitle)} borderColor="red">
        <Text color="red" bold>
          {deploy.errorMessage.split('\n')[0]}
        </Text>
        {deploy.errorMessage
          .split('\n')
          .slice(1)
          .map((line, i) => (
            <Text key={i} dimColor>
              {line}
            </Text>
          ))}
        {deploy.errorTip ? (
          <>
            <Text> </Text>
            {deploy.errorTip.split('\n').map((line, i) => (
              <Text key={`tip-${i}`} color="yellow">
                {line}
              </Text>
            ))}
          </>
        ) : null}
      </BoxPanel>
      <Text> </Text>
      <SelectInput items={retryItems} onSelect={(item) => navigate(item.value)} itemComponent={CyanItem} />
    </Box>
  );
}
