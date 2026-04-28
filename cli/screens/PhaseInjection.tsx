/**
 * Start Simulation Phase screen — trigger simulation phases on demand.
 *
 * Multi-step local state: select → confirm → sending → result → error
 * Uses SelectInput for phase selection, ConfirmPrompt for confirmation,
 * Spinner during SQS message sending, and BoxPanel for result display.
 */

import { useContext, useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import Spinner from 'ink-spinner';
import chalk from 'chalk';
import * as aws from '../aws.js';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import ConfirmPrompt from '../components/ConfirmPrompt.js';
import type { ScreenProps } from '../types.js';
import CyanItem from '../components/CyanItem.js';

type PhaseStep = 'select' | 'confirm' | 'sending' | 'result' | 'error';

interface PhaseOption {
  label: string;
  value: number;
  description: string;
}

const PHASE_OPTIONS: PhaseOption[] = [
  {
    label: 'Phase 1 — Normal Operations',
    value: 1,
    description: 'Standard e-commerce flow with typical success rates',
  },
  {
    label: 'Phase 2 — Payment Gateway Failure',
    value: 2,
    description: 'One of the payment gateways begins failing, causing payment failures and timeouts',
  },
  {
    label: 'Phase 3 — Auth Service Degradation',
    value: 3,
    description: 'Identity provider becomes unavailable, causing auth errors and latency spike',
  },
];

type SelectMenuItem = { label: string; value: number | 'back' };

const PHASE_MENU_ITEMS: SelectMenuItem[] = [
  ...PHASE_OPTIONS.map((p) => ({ label: p.label, value: p.value })),
  { label: '← Back', value: 'back' },
];

const PHASE_TIPS: Record<
  number,
  {
    background: string;
    alarms: string[];
    queries: string[];
    contributorInsights: string[];
    dashboardWidgets: string[];
  }
> = {
  1: {
    background:
      "The Users Lambda continuously orchestrates synthetic e-commerce transactions — search → auth → orders → payments → audit — at normal rates. This is the default phase that runs automatically after deployment. You don't need to inject it unless you want to restart baseline traffic.",
    alarms: [],
    queries: [
      'Ecommerce/Operations/ServiceHealth — verify all services are healthy',
      'Ecommerce/Business/OrderFunnel — observe the normal checkout funnel',
    ],
    contributorInsights: [],
    dashboardWidgets: [],
  },
  2: {
    background:
      'One of the three payment gateways has become unhealthy and is timing out on every transaction routed to it. Since the platform distributes payments across gateways (~33% each), roughly a third of all payment attempts are failing with a gateway timeout. The other two gateways continue operating normally.',
    alarms: [
      'Ecommerce-Payments-GatewayFailureRate — FailureCount > 2 for 1 datapoint within 1 minute',
      'Ecommerce-SLA-Breach-Composite — any of the SLA alarms goes in Alarm',
      'Ecommerce-Payments-HighLatency — Latency > 1000 for 2 datapoints within 2 minutes',
      'Ecommerce-SLA-Latency — composite alarm fires',
    ],
    queries: [
      'Ecommerce/Debugging/PaymentErrors (CWLI) — payment error details',
      'Ecommerce/Debugging/GatewayHealthOverTime (CWLI) — gateway failure count binned by 1-minute intervals',
      'Ecommerce/Debugging/GatewayErrorBreakdown (CWLI) — per-gateway success vs failure summary',
    ],
    contributorInsights: ['Payments-GatewayFailures — see which gateway is dominating the failure count'],
    dashboardWidgets: ['See the Payments service section in the dashboard'],
  },
  3: {
    background:
      'The upstream identity provider has become unavailable. The auth service retries the unreachable provider before giving up, causing both high latency (~2.5s per request) and a 70% error rate. Requests fire rapidly, amplifying the impact — most checkout flows fail at the auth step, causing order throughput to drop.',
    alarms: [
      'Ecommerce-Auth-Error-Spike — auth service errors exceed 5/min',
      'Ecommerce-Auth-Latency — average auth latency exceeds 800ms',
      'Ecommerce-Auth-LatencyAnomaly — anomaly detection flags unusual auth duration',
      'Ecommerce-SLA-Latency — composite latency alarm fires',
      'Ecommerce-SLA-Breach-Composite — SLA composite alarm fires',
    ],
    queries: [
      'Ecommerce/Security/AuthServiceErrors — see identity_provider_unavailable as the error reason',
      'Ecommerce/Debugging/AuthServiceErrors — raw ERROR logs from the auth service',
      'Ecommerce/Debugging/AuthErrorReasons — auth error count by reason over time',
      'Ecommerce/Security/AuthRejections — compare: user rejections stay at baseline levels',
      'Ecommerce/Operations/TopErrorsByService — auth service dominates the error list',
      'Ecommerce/Operations/SlowestRequests — auth requests at the top with 2.5s+ latency',
    ],
    contributorInsights: [],
    dashboardWidgets: [
      'Auth Service Errors Over Time — identity_provider_unavailable spikes (Auth section)',
      'Auth Request Outcomes — ErrorCount line spikes (Auth section)',
      'Auth Latency P50/P99/Avg — all spike to ~2.5s (Auth section)',
      'Recent Auth Service Errors — table fills with identity_provider_unavailable (Auth section)',
    ],
  },
};

const nextItems = [
  { label: 'Start another phase', value: 'phase_injection' as const },
  { label: '← Back', value: 'ecommerce_menu' as const },
];

const backItem = [{ label: '← Back', value: 'ecommerce_menu' as const }];

export default function PhaseInjection({ navigate }: ScreenProps) {
  const { state } = useContext(StateContext);

  const [step, setStep] = useState<PhaseStep>('select');
  const [selectedPhase, setSelectedPhase] = useState<number>(0);
  const [messageId, setMessageId] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  // Handle phase selection from SelectInput
  const handlePhaseSelect = (item: SelectMenuItem) => {
    if (item.value === 'back') {
      navigate('ecommerce_menu');
      return;
    }
    setSelectedPhase(item.value);
    setStep('confirm');
  };

  // Handle confirmation response
  const handleConfirm = (confirmed: boolean) => {
    if (!confirmed) {
      navigate('ecommerce_menu');
      return;
    }
    setStep('sending');
  };

  // Phase: sending — fetch queue URL and send SQS message
  useEffect(() => {
    if (step !== 'sending') return;

    const region = state.region;

    // Step 1: Get queue URL
    const queueUrl = aws.getQueueUrl(region) as string | null;
    if (!queueUrl) {
      setErrorMessage(
        chalk.bold.red('Could not find the SQS queue.') +
          '\n\nMake sure the EcommerceMarketplaceSampleApplication stack is deployed.',
      );
      setStep('error');
      return;
    }

    // Step 2: Send SQS message
    const phaseDuration = ({ 2: 70, 3: 65 } as Record<number, number>)[selectedPhase] || 25;
    const [ok, detail] = aws.sendSqsMessage(queueUrl, selectedPhase, phaseDuration, region) as [boolean, string];

    if (!ok) {
      setErrorMessage(chalk.bold.red('Failed to start simulation phase.') + '\n\n' + detail);
      setStep('error');
      return;
    }

    setMessageId(detail);
    setStep('result');
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const phaseInfo = PHASE_OPTIONS.find((p) => p.value === selectedPhase);

  // --- Render ---

  // Select phase step
  if (step === 'select') {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.red('Start Simulation Phase')} borderColor="red">
          <Text> </Text>
          <Text>Simulation phases run for a set duration to simulate service issues.</Text>
          <Text>The effects show up in alarms, dashboards, and logs for observability.</Text>
          <Text> </Text>
          <Text>
            <Text bold color="cyan">
              Phase 1
            </Text>{' '}
            — Normal operations (baseline, runs by default)
          </Text>
          <Text>
            <Text bold color="yellow">
              Phase 2
            </Text>{' '}
            — Payment gateway failure
          </Text>
          <Text>
            <Text bold color="magenta">
              Phase 3
            </Text>{' '}
            — Auth service degradation
          </Text>
          <Text> </Text>
          <Text>Phase 1 runs continuously after deployment. Inject Phase 2 or 3 to</Text>
          <Text>simulate a failure scenario. Wait a couple of minutes after injection</Text>
          <Text>for alarms to trigger and the scenario to take effect.</Text>
          <Text> </Text>
          <Text dimColor>The current running phase will finish before the new phase starts.</Text>
        </BoxPanel>
        <Text> </Text>
        <Text bold> Select phase to start:</Text>
        <SelectInput items={PHASE_MENU_ITEMS} onSelect={handlePhaseSelect} itemComponent={CyanItem} />
      </Box>
    );
  }

  // Confirm step
  if (step === 'confirm' && phaseInfo) {
    return (
      <Box flexDirection="column">
        <Banner />
        <Text> </Text>
        <Text>
          {' '}
          <Text bold>Selected:</Text> {phaseInfo.label}
        </Text>
        <Text dimColor> {phaseInfo.description}</Text>
        <Text> </Text>
        <ConfirmPrompt message={`Start Phase ${selectedPhase}?`} defaultValue={false} onConfirm={handleConfirm} />
      </Box>
    );
  }

  // Sending step — show spinner
  if (step === 'sending') {
    return (
      <Box flexDirection="column">
        <Banner />
        <Box>
          <Text color="cyan" bold>
            {' '}
            <Spinner type="dots" /> Starting simulation phase (Phase {selectedPhase})...
          </Text>
        </Box>
      </Box>
    );
  }

  // Result step — show success and next actions
  if (step === 'result' && phaseInfo) {
    const tips = PHASE_TIPS[selectedPhase];
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.green('Success')} borderColor="green">
          <Text bold color="green">
            [✓] Phase {selectedPhase} queued
          </Text>
          <Text> </Text>
          <Text>
            Phase: <Text bold>{phaseInfo.label}</Text>
          </Text>
          <Text>
            MessageId: <Text bold>{messageId}</Text>
          </Text>
          <Text> </Text>
          <Text>The Phase {selectedPhase} message is now in the SQS FIFO queue.</Text>
          <Text>It will execute after the current in-flight phase completes.</Text>
          <Text> </Text>
          {tips?.background && (
            <>
              <Text bold>What happens:</Text>
              <Text> {tips.background}</Text>
              <Text> </Text>
            </>
          )}
          {tips && tips.alarms.length > 0 && (
            <>
              <Text bold>Alarms to watch:</Text>
              {tips.alarms.map((a, i) => (
                <Text key={`a-${i}`}> • {a}</Text>
              ))}
              <Text> </Text>
            </>
          )}
          {tips && tips.queries.length > 0 && (
            <>
              <Text bold>Log Insights queries to try:</Text>
              {tips.queries.map((q, i) => (
                <Text key={`q-${i}`}> • {q}</Text>
              ))}
              <Text> </Text>
            </>
          )}
          {tips && tips.contributorInsights.length > 0 && (
            <>
              <Text bold>Contributor Insights rules:</Text>
              {tips.contributorInsights.map((c, i) => (
                <Text key={`c-${i}`}> • {c}</Text>
              ))}
              <Text> </Text>
            </>
          )}
          {tips && tips.dashboardWidgets.length > 0 && (
            <>
              <Text bold>Dashboard widgets:</Text>
              {tips.dashboardWidgets.map((d, i) => (
                <Text key={`d-${i}`}> • {d}</Text>
              ))}
              <Text> </Text>
            </>
          )}
          <Text dimColor>Normal operations resume automatically after the phase.</Text>
        </BoxPanel>
        <Text> </Text>
        <Text bold> What would you like to do next?</Text>
        <SelectInput
          items={nextItems}
          itemComponent={CyanItem}
          onSelect={(item) => {
            if (item.value === 'phase_injection') {
              // Reset to select step for another phase
              setStep('select');
              setSelectedPhase(0);
              setMessageId('');
            } else {
              navigate(item.value);
            }
          }}
        />
      </Box>
    );
  }

  // Error step — show error and back navigation
  return (
    <Box flexDirection="column">
      <Banner />
      <BoxPanel title={chalk.bold.red('Error')} borderColor="red">
        {errorMessage.split('\n').map((line, i) => (
          <Text key={i} {...(i === 0 ? { bold: true, color: 'red' as const } : { dimColor: true })}>
            {line}
          </Text>
        ))}
      </BoxPanel>
      <Text> </Text>
      <SelectInput items={backItem} onSelect={() => navigate('ecommerce_menu')} itemComponent={CyanItem} />
    </Box>
  );
}
