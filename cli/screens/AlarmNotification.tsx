/**
 * Alarm Notification screen — subscribe email to auth service alarms via SNS.
 *
 * Multi-step local state: input → subscribing → result
 * Uses TextInput for email input, ConfirmPrompt for Phase 3 demo confirmation,
 * Spinner during SNS subscription and alarm attachment, and BoxPanel for result display.
 */

import { useContext, useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import TextInput from 'ink-text-input';
import SelectInput from 'ink-select-input';
import Spinner from 'ink-spinner';
import chalk from 'chalk';
import * as aws from '../aws.js';
import { NOTIFICATION_ALARM_NAMES } from '../constants.js';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import ConfirmPrompt from '../components/ConfirmPrompt.js';
import type { ScreenProps } from '../types.js';
import CyanItem from '../components/CyanItem.js';

type AlarmStep = 'input' | 'subscribing' | 'result' | 'confirm_demo' | 'injecting' | 'error';

const backItem = [{ label: '← Back', value: 'ecommerce_menu' as const }];

export default function AlarmNotification({ navigate }: ScreenProps) {
  const { state } = useContext(StateContext);

  const [step, setStep] = useState<AlarmStep>('input');
  const [email, setEmail] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [allAlarmsOk, setAllAlarmsOk] = useState<boolean>(true);
  const [, setTopicArn] = useState<string>('');
  const [demoResult, setDemoResult] = useState<string>('');
  const [resolvedTopicArn, setResolvedTopicArn] = useState<string | null>(null);
  const [topicChecked, setTopicChecked] = useState(false);

  // Check for topic ARN once on mount — avoid calling on every render
  useEffect(() => {
    const arn = aws.getSnsTopicArn(state.region) as string | null;
    setResolvedTopicArn(arn);
    setTopicChecked(true);
  }, [state.region]);

  // Handle email submission
  const handleEmailSubmit = (value: string) => {
    const trimmed = value.trim();

    if (!trimmed) {
      navigate('ecommerce_menu');
      return;
    }

    if (trimmed.startsWith('-')) {
      setErrorMessage(chalk.bold.red("✗ That doesn't look like a valid email address."));
      setStep('error');
      return;
    }

    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) {
      setErrorMessage(chalk.bold.red("✗ That doesn't look like a valid email address."));
      setStep('error');
      return;
    }

    setEmail(trimmed);
    setStep('subscribing');
  };

  // Phase: subscribing — subscribe email and attach to alarms
  useEffect(() => {
    if (step !== 'subscribing') return;

    const region = state.region;
    const arn = aws.getSnsTopicArn(region) as string | null;

    if (!arn) {
      setErrorMessage(
        chalk.bold.red('Could not find the alarm notification topic.') +
          '\n\nMake sure the stack is fully deployed before setting up notifications.',
      );
      setStep('error');
      return;
    }

    setTopicArn(arn);

    // Subscribe email to topic
    const [subOk, subResult] = aws.subscribeEmailToTopic(arn, email, region) as [boolean, string];
    if (!subOk) {
      setErrorMessage(chalk.bold.red(`Failed to subscribe: ${subResult}`));
      setStep('error');
      return;
    }

    // Attach to alarms
    let alarmsOk = true;
    for (const alarmName of NOTIFICATION_ALARM_NAMES) {
      const [ok] = aws.attachSnsToAlarm(alarmName, arn, region) as [boolean, string];
      if (!ok) {
        alarmsOk = false;
      }
    }

    setAllAlarmsOk(alarmsOk);
    setStep('result');
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle Phase 3 demo confirmation
  const handleDemoConfirm = (confirmed: boolean) => {
    if (!confirmed) {
      navigate('ecommerce_menu');
      return;
    }
    setStep('injecting');
  };

  // Phase: injecting — send Phase 3 SQS message
  useEffect(() => {
    if (step !== 'injecting') return;

    const region = state.region;
    const queueUrl = aws.getQueueUrl(region) as string | null;

    if (!queueUrl) {
      setDemoResult('error_no_queue');
      setStep('result');
      return;
    }

    const [ok, result] = aws.sendSqsMessage(queueUrl, 3, 65, region) as [boolean, string];
    if (!ok) {
      setDemoResult(`error:${result}`);
    } else {
      setDemoResult('injected');
    }
    // Stay on result step — re-render will show updated demoResult
    setStep('result');
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Render ---

  // Topic not found — early exit (wait until check completes)
  if (step === 'input' && topicChecked && !resolvedTopicArn) {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.red('Topic Not Found')} borderColor="red">
          <Text bold color="red">
            Could not find the alarm notification topic.
          </Text>
          <Text> </Text>
          <Text dimColor>Make sure the stack is fully deployed before setting up notifications.</Text>
        </BoxPanel>
        <Text> </Text>
        <SelectInput items={backItem} onSelect={() => navigate('ecommerce_menu')} itemComponent={CyanItem} />
      </Box>
    );
  }

  // Input step — show info panel and email prompt
  if (step === 'input') {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.cyan('Alarm Notifications')} borderColor="cyan">
          <Text bold color="cyan">
            Alarm Notifications
          </Text>
          <Text> </Text>
          <Text dimColor>You can set up SNS email notifications, EventBridge actions, or other</Text>
          <Text dimColor>integrations on your alarms to get notified when they trigger.</Text>
          <Text> </Text>
          <Text bold>Set up email notifications for these alarms:</Text>
          <Text> </Text>
          {NOTIFICATION_ALARM_NAMES.map((name: string) => (
            <Text key={name}>
              {' '}
              • <Text bold>{name}</Text>
            </Text>
          ))}
          <Text> </Text>
          <Text dimColor>These alarms fire when Phase 3 (Auth Service Degradation) is injected.</Text>
          <Text dimColor>Phase 3 simulates an identity provider becoming unavailable, causing</Text>
          <Text dimColor>auth service errors and latency spikes that trigger these alarms.</Text>
          <Text> </Text>
          <Text color="yellow">You'll receive a confirmation email from AWS SNS first —</Text>
          <Text color="yellow">click the link in that email to activate notifications.</Text>
        </BoxPanel>
        <Text> </Text>
        <Box>
          <Text bold> Enter your email address (or leave blank to cancel): </Text>
          <TextInput value={email} onChange={setEmail} onSubmit={handleEmailSubmit} />
        </Box>
      </Box>
    );
  }

  // Subscribing step — show spinner
  if (step === 'subscribing') {
    return (
      <Box flexDirection="column">
        <Banner />
        <Box>
          <Text color="yellow" bold>
            {' '}
            <Spinner type="dots" /> Subscribing {email} and attaching to alarms...
          </Text>
        </Box>
      </Box>
    );
  }

  // Injecting step — show spinner
  if (step === 'injecting') {
    return (
      <Box flexDirection="column">
        <Banner />
        <Box>
          <Text color="yellow" bold>
            {' '}
            <Spinner type="dots" /> Injecting Phase 3 — Auth Service Degradation...
          </Text>
        </Box>
      </Box>
    );
  }

  // Result step — show success or partial success
  if (step === 'result' && allAlarmsOk && !demoResult) {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.green('Notification Setup Complete')} borderColor="green">
          <Text bold color="green">
            All set!
          </Text>
          <Text> </Text>
          <Text>
            {' '}
            A confirmation email has been sent to <Text bold>{email}</Text>
          </Text>
          <Text> Click the link in that email to activate notifications</Text>
        </BoxPanel>
        <Text> </Text>
        <ConfirmPrompt
          message="Start the alarm demo now? (injects Phase 3 automatically)"
          defaultValue={true}
          onConfirm={handleDemoConfirm}
        />
      </Box>
    );
  }

  if (step === 'result' && allAlarmsOk && demoResult === 'injected') {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.green('Notification Setup Complete')} borderColor="green">
          <Text bold color="green">
            All set!
          </Text>
          <Text> </Text>
          <Text>
            {' '}
            A confirmation email has been sent to <Text bold>{email}</Text>
          </Text>
          <Text> Click the link in that email to activate notifications</Text>
        </BoxPanel>
        <Text> </Text>
        <Text bold color="green">
          {' '}
          [✓] Phase 3 injected!
        </Text>
        <Text> </Text>
        <BoxPanel title={chalk.bold.cyan('Alarm Demo Running')} borderColor="cyan">
          <Text bold color="cyan">
            What to do now:
          </Text>
          <Text> </Text>
          <Text> 1. Check your email — confirm the SNS subscription first</Text>
          <Text> 2. Visit the Alarms page to see new alarms trigger, especially Auth-Latency</Text>
          <Text> 3. Wait 1-2 minutes for alarms to fire and emails to arrive</Text>
          <Text> </Text>
          <Text dimColor>Phase 3 simulates an identity provider becoming unavailable, causing auth service errors</Text>
          <Text dimColor>and latency spikes that trip the alarm thresholds.</Text>
        </BoxPanel>
        <Text> </Text>
        <SelectInput items={backItem} onSelect={() => navigate('ecommerce_menu')} itemComponent={CyanItem} />
      </Box>
    );
  }

  if (step === 'result' && allAlarmsOk && demoResult.startsWith('error')) {
    const errorDetail =
      demoResult === 'error_no_queue'
        ? 'Could not find the simulation queue.'
        : `Failed to inject Phase 3: ${demoResult.replace('error:', '')}`;
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.green('Notification Setup Complete')} borderColor="green">
          <Text bold color="green">
            All set!
          </Text>
          <Text> </Text>
          <Text>
            {' '}
            A confirmation email has been sent to <Text bold>{email}</Text>
          </Text>
          <Text> Click the link in that email to activate notifications</Text>
        </BoxPanel>
        <Text> </Text>
        <Text bold color="red">
          {' '}
          {errorDetail}
        </Text>
        <Text dimColor> Trigger Phase 3 manually from the main menu instead.</Text>
        <Text> </Text>
        <SelectInput items={backItem} onSelect={() => navigate('ecommerce_menu')} itemComponent={CyanItem} />
      </Box>
    );
  }

  if (step === 'result' && !allAlarmsOk) {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.yellow('Partial Setup')} borderColor="yellow">
          <Text bold color="yellow">
            Partially configured.
          </Text>
          <Text> </Text>
          <Text>
            {' '}
            Confirmation email sent to <Text bold>{email}</Text>
          </Text>
          <Text> Some alarms could not be attached — they may not exist yet.</Text>
          <Text> Make sure the stack is fully deployed.</Text>
        </BoxPanel>
        <Text> </Text>
        <SelectInput items={backItem} onSelect={() => navigate('ecommerce_menu')} itemComponent={CyanItem} />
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
