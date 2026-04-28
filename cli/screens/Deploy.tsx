/**
 * Deploy screen — orchestrates CDK stack creation with progress display.
 *
 * Multi-phase local state: bootstrap → deploying → done → failed
 * Uses useEffect for CDK bootstrap check, deploy initiation, and polling.
 */

import { useContext, useState, useEffect, useRef } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import Spinner from 'ink-spinner';
import chalk from 'chalk';
import * as aws from '../aws.js';
import { CDK_STACK_NAME, POLL_INTERVAL } from '../constants.js';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import { getFriendlyLabel, generateCfnLink } from '../links.js';
import type { ScreenProps } from '../types.js';
import type { CdkProcess } from '../aws.js';
import CyanItem from '../components/CyanItem.js';

type DeployPhase = 'already_deployed' | 'bootstrap' | 'deploying' | 'done' | 'failed';

interface DeployState {
  phase: DeployPhase;
  progress: number;
  activity: string;
  errorMessage: string;
  errorTitle: string;
  errorTip: string;
}

const CDK_TOTAL = 108;

function formatProgress(done: number, total: number, activity: string): string {
  const pct = Math.round((done / total) * 100);
  const barLen = 30;
  const filled = Math.round((done / total) * barLen);
  const bar = '█'.repeat(filled) + '░'.repeat(barLen - filled);
  return `Ecommerce Stack ${bar} ${done}/${total} (${pct}%) ${activity}`;
}

function getFailureReason(region: string): string {
  const events = aws.getStackEvents(CDK_STACK_NAME, region);
  for (const e of events) {
    if (e.status === 'CREATE_FAILED') {
      return `Resource ${e.logical_id || 'unknown'} failed to create`;
    }
  }
  return 'Unknown reason';
}

const FAIL_STATUSES = [
  'CREATE_FAILED',
  'ROLLBACK_IN_PROGRESS',
  'ROLLBACK_COMPLETE',
  'DELETE_IN_PROGRESS',
  'UPDATE_ROLLBACK_IN_PROGRESS',
  'UPDATE_ROLLBACK_COMPLETE',
];

const backItem = [{ label: '← Back', value: 'main_menu' as const }];

export default function Deploy({ navigate }: ScreenProps) {
  const { state, updateState } = useContext(StateContext);

  const [deploy, setDeploy] = useState<DeployState>({
    phase: state.ecommerce_deployed ? 'already_deployed' : 'bootstrap',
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
  const tickRef = useRef(POLL_INTERVAL); // poll immediately on first tick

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

    const region = state.region || 'us-east-1';

    // 1. Check CDK bootstrap
    const [bootstrapOk, bootstrapMsg] = aws.ensureCdkBootstrap(region) as [boolean, string];
    if (!bootstrapOk) {
      setDeploy((prev) => ({
        ...prev,
        phase: 'failed',
        errorTitle: 'Bootstrap Error',
        errorMessage: `CDK bootstrap failed\n\n${bootstrapMsg}`,
        errorTip: 'Tip: Try running manually:\n  cdk bootstrap aws://<ACCOUNT_ID>/<REGION>',
      }));
      return;
    }

    // 2. Start CDK deploy
    const [ok, errMsg, cdkProcess] = aws.startCdkDeploy(region) as [boolean, string, CdkProcess | null];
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
  }, [deploy.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phase: deploying — poll stack events on an interval
  useEffect(() => {
    if (deploy.phase !== 'deploying') return;

    const region = state.region || 'us-east-1';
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
        return;
      }

      tickRef.current = 0;

      // Detect stack
      if (!stackDetectedRef.current) {
        const stackStatus = aws.getStackStatus(CDK_STACK_NAME, region);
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
      const events = aws.getStackEvents(CDK_STACK_NAME, region);
      if (events.length) {
        consecutiveFailuresRef.current = 0;
        for (const event of events) {
          if (!event.event_id || seenEventIdsRef.current.has(event.event_id)) continue;
          seenEventIdsRef.current.add(event.event_id);
          if (event.logical_id === CDK_STACK_NAME) continue;
          const label = getFriendlyLabel(event.resource_type, event.logical_id);
          if (!label) continue;
          if (event.status.endsWith('COMPLETE')) localDone++;
          else if (event.status.endsWith('IN_PROGRESS')) localActivity = label;
        }
      } else {
        consecutiveFailuresRef.current++;
      }

      // Check stack status
      const stackStatus = aws.getStackStatus(CDK_STACK_NAME, region);

      if (['CREATE_COMPLETE', 'UPDATE_COMPLETE'].includes(stackStatus as string)) {
        localDone = CDK_TOTAL;
        try {
          cdkProcessRef.current?.kill();
        } catch {
          /* already dead */
        }
        updateState({ ecommerce_deployed: true });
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
        const reason = getFailureReason(region);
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
          errorTip: `Check status manually:\n  aws cloudformation describe-stacks --stack-name ${CDK_STACK_NAME}`,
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

  // Already deployed
  if (deploy.phase === 'already_deployed') {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.cyan('Already Deployed')} borderColor="cyan">
          <Text bold color="green">
            The sample stack is already deployed!
          </Text>
          <Text> </Text>
          <Text>You can go directly to the Feature Explorer to explore CloudWatch features.</Text>
        </BoxPanel>
        <Text> </Text>
        <SelectInput
          items={[
            { label: 'Go to Ecommerce Menu →', value: 'ecommerce_menu' as const },
            { label: '← Back', value: 'main_menu' as const },
          ]}
          onSelect={(item) => navigate(item.value)}
          itemComponent={CyanItem}
        />
      </Box>
    );
  }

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
    const cfnLink = generateCfnLink(state.region, CDK_STACK_NAME);
    const progressText = formatProgress(deploy.progress, CDK_TOTAL, deploy.activity);

    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel borderColor="cyan">
          <Text bold color="cyan">
            {' '}
            Amazon CloudWatch
          </Text>
          <Text> </Text>
          <Text> CloudWatch is AWS's observability service — it collects logs, metrics, and events</Text>
          <Text> from your AWS resources and applications, giving you a unified view of operational health.</Text>
          <Text> </Text>
          <Text bold color="cyan">
            {' '}
            What's being deployed
          </Text>
          <Text> </Text>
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
          <Text dimColor> Deployment takes ~5 mins.</Text>
          <Text dimColor> Wait for ~5-10 mins for the stack to get deployed.</Text>
        </BoxPanel>
        <Text> </Text>
        <Text bold color="cyan">
          {' '}
          Deployment Progress
        </Text>
        <Text dimColor> This is the CloudFormation stack — the set of AWS resources being deployed.</Text>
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
          [✓] Deployment complete! <Text dimColor>({CDK_TOTAL} resources)</Text>
        </Text>
        <Text> </Text>
        <SelectInput
          items={[
            { label: 'Go to Ecommerce Menu →', value: 'ecommerce_menu' as const },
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
      <SelectInput items={backItem} onSelect={() => navigate('main_menu')} itemComponent={CyanItem} />
    </Box>
  );
}
