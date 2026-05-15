/**
 * Security Simulation screen — trigger SecurityOps scenario phases on demand.
 *
 * Multi-step local state: select → confirm → sending → result → error
 * Uses SelectInput for phase selection, ConfirmPrompt for confirmation,
 * Spinner during SQS message sending, and BoxPanel for result display.
 */

import { useState, useEffect, useContext } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import Spinner from 'ink-spinner';
import chalk from 'chalk';
import * as aws from '../aws.js';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import ConfirmPrompt from '../components/ConfirmPrompt.js';
import type { ScreenProps, ScreenName } from '../types.js';
import CyanItem from '../components/CyanItem.js';

type PhaseStep = 'select' | 'confirm' | 'sending' | 'result' | 'error';

interface PhaseOption {
  label: string;
  value: string;
  description: string;
}

const PHASE_OPTIONS: PhaseOption[] = [
  {
    label: 'Phase 1 — Baseline (Normal Operations)',
    value: 'baseline',
    description: 'Standard network checks and routine API calls',
  },
  {
    label: 'Phase 2 — Reconnaissance (Port Scanning)',
    value: 'reconnaissance',
    description: 'Wide-range port scanning of victim instances',
  },
  {
    label: 'Phase 3 — Escalation (Privilege Escalation)',
    value: 'escalation',
    description: 'IAM user creation, policy attachment, security group creation',
  },
  {
    label: 'Phase 4 — Cleanup (Cover Tracks)',
    value: 'cleanup',
    description: 'Log group deletion, trail stopping, trail deletion',
  },
];

const PHASE_TIPS: Record<string, { background?: string; alarms: string[]; queries: string[] }> = {
  baseline: {
    background:
      'The orchestrator invokes the Network Scanner (port 80/8443 health checks) and API Caller (DescribeInstances, ListBuckets) to generate normal VPC flow logs and CloudTrail events.',
    alarms: ['SecurityOps-BaselineGap (should stay OK while baseline runs)'],
    queries: [
      'SecurityOps/VPC Flow Logs/BaselinePairs — request/response pairing on service ports',
      'SecurityOps/VPC Flow Logs/ByteTransferStats — byte transfer averages by IP pair',
    ],
  },
  reconnaissance: {
    background:
      'The Network Scanner Lambda performs a wide port sweep against the victim instance, generating single-packet SYN probes that appear as Blocked entries in VPC flow logs.\n\n💡 DevOps Agent: When alarms fire, an investigation is automatically triggered. Open the DevOps Agent console to see the root cause analysis.',
    alarms: [
      'SecurityOps-PortScanDetected — wide port sweep triggers this',
      'SecurityOps-VpcFlowRejects — spike in REJECT entries from scan traffic',
    ],
    queries: [
      'SecurityOps/VPC Flow Logs/SinglePacketProbes — single-packet SYN probes',
      'SecurityOps/VPC Flow Logs/ReconPortScan — recon traffic excluding baseline ports',
      'SecurityOps/VPC Flow Logs/RejectedFlows — all rejected connections',
    ],
  },
  escalation: {
    background:
      'The API Caller Lambda attempts to create an IAM user, attach AdministratorAccess, and create a security group — these are high-severity actions detected by alarms, metric filters, and Log Insights queries.\n\n💡 DevOps Agent: When alarms fire, an investigation is automatically triggered. Open the DevOps Agent console to see the root cause analysis.',
    alarms: ['SecurityOps-IamEscalation — IAM write actions (CreateUser, AttachUserPolicy)'],
    queries: [
      'SecurityOps/CloudTrail/EscalationActivity — IAM and EC2 mutations by API Caller Lambda',
      'SecurityOps/CloudTrail/IamWriteActions — privilege escalation API calls',
      'SecurityOps/CloudTrail/SecurityGroupChanges — security group modifications',
      'SecurityOps/CloudTrail/WriteOperations — all non-read API activity',
    ],
  },
  cleanup: {
    background:
      'The API Caller Lambda attempts anti-forensics actions — deleting log groups, stopping CloudTrail logging, and deleting trails — generating CloudTrail events that trigger the CleanupAttempt alarm.\n\n💡 DevOps Agent: When alarms fire, an investigation is automatically triggered. Open the DevOps Agent console to see the root cause analysis.',
    alarms: ['SecurityOps-CleanupAttempt — anti-forensics activity (DeleteLogGroup, StopLogging)'],
    queries: [
      'SecurityOps/CloudTrail/AntiForensics — log deletion and trail tampering',
      'SecurityOps/CloudTrail/ErrorSummary — failed API calls during cleanup',
      'SecurityOps/CloudTrail/ApiCallerActivity — all API Caller Lambda activity',
    ],
  },
};

const nextItems = [
  { label: 'Start another phase', value: 'security_phase_injection' as const },
  { label: '← Back', value: 'security_menu' as const },
];

const backItem = [{ label: '← Back', value: 'security_menu' as const }];

export default function SecurityPhaseInjection({ navigate }: ScreenProps) {
  const { state } = useContext(StateContext);
  const [step, setStep] = useState<PhaseStep>('select');
  const [selectedPhase, setSelectedPhase] = useState<string>('');
  const [messageId, setMessageId] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isPhaseExecuting, setIsPhaseExecuting] = useState<boolean>(false);

  // Handle phase selection from SelectInput
  const handlePhaseSelect = (item: { label: string; value: string }) => {
    setSelectedPhase(item.value);
    setStep('confirm');
  };

  // Handle confirmation response
  const handleConfirm = (confirmed: boolean) => {
    if (!confirmed) {
      navigate('security_menu' as ScreenName);
      return;
    }
    setStep('sending');
  };

  // Phase: sending — fetch queue URL and send SQS message
  useEffect(() => {
    if (step !== 'sending') return;

    setIsPhaseExecuting(true);

    // Primary region for SecurityOps queue from state
    const region = state.security_region || 'us-east-1';

    // Step 1: Get security queue URL
    const queueUrl = aws.getSecurityQueueUrl(region) as string | null;
    if (!queueUrl) {
      setErrorMessage(
        chalk.bold.red('Could not find the SecurityOps SQS queue.') +
          '\n\nMake sure the SecurityOpsSampleApplication is deployed.',
      );
      setStep('error');
      setIsPhaseExecuting(false);
      return;
    }

    // Step 2: Send SQS message
    const [ok, detail] = aws.sendSecuritySqsMessage(queueUrl, selectedPhase, region) as [boolean, string];

    if (!ok) {
      setErrorMessage(chalk.bold.red('Failed to start simulation phase.') + '\n\n' + detail);
      setStep('error');
      setIsPhaseExecuting(false);
      return;
    }

    setMessageId(detail);
    setStep('result');
    setIsPhaseExecuting(false);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const phaseInfo = PHASE_OPTIONS.find((p) => p.value === selectedPhase);

  // --- Render ---

  // Select phase step
  if (step === 'select') {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.magenta('Start Simulation Phase')} borderColor="magenta">
          <Text bold color="magenta">
            Security Simulation
          </Text>
          <Text> </Text>
          <Text>Start a security scenario phase in the SecurityOps queue:</Text>
          <Text> </Text>
          <Text>
            <Text bold color="green">
              Phase 1
            </Text>{' '}
            — Baseline: standard network checks and routine API calls
          </Text>
          <Text>
            <Text bold color="cyan">
              Phase 2
            </Text>{' '}
            — Reconnaissance: wide-range port scanning of victim instances
          </Text>
          <Text>
            <Text bold color="yellow">
              Phase 3
            </Text>{' '}
            — Escalation: IAM user creation, policy attachment, security group creation
          </Text>
          <Text>
            <Text bold color="magenta">
              Phase 4
            </Text>{' '}
            — Cleanup: log group deletion, trail stopping, trail deletion
          </Text>
          <Text> </Text>
          <Text>The selected phase will:</Text>
          <Text> 1. Queue behind any currently running phase</Text>
          <Text> 2. Execute via the Orchestrator Lambda</Text>
          <Text> 3. Invoke the appropriate executor (Network Scanner or API Caller)</Text>
          <Text> </Text>
          <Text dimColor>The current running phase will finish before the new phase starts.</Text>
        </BoxPanel>
        <Text> </Text>
        {isPhaseExecuting ? (
          <Text color="yellow" bold>
            {' '}
            A phase is currently executing. Please wait...
          </Text>
        ) : (
          <>
            <Text bold> Select phase to start:</Text>
            <SelectInput items={PHASE_OPTIONS} onSelect={handlePhaseSelect} itemComponent={CyanItem} />
          </>
        )}
      </Box>
    );
  }

  // Confirm step
  if (step === 'confirm' && phaseInfo) {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.magenta('Start Simulation Phase')} borderColor="magenta">
          <Text bold color="magenta">
            Security Simulation
          </Text>
        </BoxPanel>
        <Text> </Text>
        <Text>
          {' '}
          <Text bold>Selected:</Text> {phaseInfo.label}
        </Text>
        <Text dimColor> {phaseInfo.description}</Text>
        <Text> </Text>
        <ConfirmPrompt message={`Start ${selectedPhase} phase?`} defaultValue={false} onConfirm={handleConfirm} />
      </Box>
    );
  }

  // Sending step — show spinner
  if (step === 'sending') {
    return (
      <Box flexDirection="column">
        <Banner />
        <Box>
          <Text color="magenta" bold>
            {' '}
            <Spinner type="dots" /> Starting simulation phase ({selectedPhase})...
          </Text>
        </Box>
      </Box>
    );
  }

  // Result step — show success and next actions
  if (step === 'result' && phaseInfo) {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.green('Success')} borderColor="green">
          <Text bold color="green">
            [✓] {selectedPhase} simulation phase queued
          </Text>
          <Text> </Text>
          <Text>
            Phase: <Text bold>{phaseInfo.label}</Text>
          </Text>
          <Text>
            MessageId: <Text bold>{messageId}</Text>
          </Text>
          <Text> </Text>
          <Text>The {selectedPhase} phase message is now in the SQS FIFO queue.</Text>
          <Text>It will execute after any in-flight phase completes.</Text>
          <Text> </Text>
          {PHASE_TIPS[selectedPhase]?.background && (
            <>
              <Text bold>What happens:</Text>
              <Text> {PHASE_TIPS[selectedPhase].background}</Text>
              <Text> </Text>
            </>
          )}
          <Text>Verify it's running:</Text>
          <Text>
            {' '}
            • <Text bold>Live Tail</Text> — open /securityops/* log groups and filter by "
            <Text italic>{selectedPhase}</Text>"
          </Text>
          <Text> </Text>
          <Text bold>Alarms to watch:</Text>
          {(PHASE_TIPS[selectedPhase]?.alarms || []).map((a, i) => (
            <Text key={`a-${i}`}> • {a}</Text>
          ))}
          <Text> </Text>
          <Text bold>Log Insights queries to try:</Text>
          {(PHASE_TIPS[selectedPhase]?.queries || []).map((q, i) => (
            <Text key={`q-${i}`}> • {q}</Text>
          ))}
          <Text> </Text>
          <Text dimColor>The phase will begin executing shortly.</Text>
        </BoxPanel>
        <Text> </Text>
        <Text bold> What would you like to do next?</Text>
        <SelectInput
          items={nextItems}
          onSelect={(item) => {
            if (item.value === 'security_phase_injection') {
              // Reset to select step for another injection
              setStep('select');
              setSelectedPhase('');
              setMessageId('');
            } else {
              navigate(item.value);
            }
          }}
          itemComponent={CyanItem}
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
      <SelectInput items={backItem} onSelect={() => navigate('security_menu' as ScreenName)} itemComponent={CyanItem} />
    </Box>
  );
}
