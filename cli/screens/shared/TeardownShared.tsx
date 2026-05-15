/**
 * Shared teardown screen — confirms and initiates stack deletion (non-blocking).
 *
 * Consolidates Teardown (Ecommerce), SecurityTeardown, and AgenticaiTeardown
 * into a single component driven by a per-stack TeardownConfig (see cli/stacks.tsx).
 *
 * Fires the CloudFormation delete-stack API call and immediately shows
 * the user a confirmation with console link and CLI commands.
 */

import { useContext, useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import chalk from 'chalk';
import Spinner from 'ink-spinner';
import * as aws from '../../aws.js';
import { StateContext } from '../../state-context.js';
import { generateCfnLink } from '../../links.js';
import BoxPanel from '../../components/BoxPanel.js';
import Banner from '../../components/Banner.js';
import ConfirmPrompt from '../../components/ConfirmPrompt.js';
import type { ScreenProps, AppState } from '../../types.js';
import type { TeardownConfig } from '../../stacks.js';
import CyanItem from '../../components/CyanItem.js';

type TeardownPhase = 'confirm' | 'initiating' | 'done' | 'error';

interface TeardownState {
  phase: TeardownPhase;
  errorMessage: string;
  region: string;
}

interface TeardownSharedProps extends ScreenProps {
  config: TeardownConfig;
}

export default function TeardownShared({ navigate, config }: TeardownSharedProps) {
  const { state, updateState } = useContext(StateContext);
  const REGION = (state as unknown as Record<string, string>)[config.regionKey] || config.defaultRegion;

  const [teardown, setTeardown] = useState<TeardownState>({
    phase: 'confirm',
    errorMessage: '',
    region: '',
  });

  const handleConfirm = (confirmed: boolean) => {
    if (!confirmed) {
      navigate(config.routes.cancel);
      return;
    }
    setTeardown({ phase: 'initiating', errorMessage: '', region: REGION });
  };

  // Phase: initiating — fire delete-stack and move to done
  useEffect(() => {
    if (teardown.phase !== 'initiating') return;

    const [ok, err] = aws.initiateStackDelete(config.cdkStackName, teardown.region) as [boolean, string];
    if (!ok) {
      setTeardown({
        phase: 'error',
        errorMessage: `Failed to initiate deletion of ${config.cdkStackName}\n\n${err}\n\nTip: Check the AWS Console for more details, or try again later.`,
        region: teardown.region,
      });
      return;
    }

    // Flip the stack's deployed flag to false for every stack uniformly.
    // Per-stack extras (state-file reset, etc.) run after via onDeleteSuccess.
    updateState({ [config.deployedKey]: false } as Partial<AppState>);

    if (config.onDeleteSuccess) {
      config.onDeleteSuccess({ state, updateState });
    }

    setTeardown({ phase: 'done', errorMessage: '', region: teardown.region });
  }, [teardown.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Render ---

  if (teardown.phase === 'confirm') {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.cyan(config.confirmTitle)} borderColor="cyan">
          <Text bold color="cyan">
            {config.confirmHeadline}
          </Text>
          <Text> </Text>
          <Text>The following stack will be deleted:</Text>
          <Text dimColor>
            {'  • '}
            {config.cdkStackName} ({REGION})
          </Text>
          <Text> </Text>
          <Text dimColor>{config.resourceDescription[0]}</Text>
          <Text dimColor>{config.resourceDescription[1]}</Text>
          {config.extraConfirmContent}
        </BoxPanel>
        <Text> </Text>
        <ConfirmPrompt message={config.confirmMessage} defaultValue={false} onConfirm={handleConfirm} />
      </Box>
    );
  }

  if (teardown.phase === 'initiating') {
    return (
      <Box flexDirection="column">
        <Banner />
        <Box>
          <Text color="cyan" bold>
            {' '}
            <Spinner type="dots" /> Initiating stack deletion...
          </Text>
        </Box>
      </Box>
    );
  }

  if (teardown.phase === 'done') {
    const doneRegion = teardown.region;
    const cfnLink = generateCfnLink(doneRegion, config.cdkStackName);
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.green('Deletion Initiated')} borderColor="green">
          <Text bold color="green">
            [✓] Stack deletion has been initiated for {config.cdkStackName}.
          </Text>
          <Text> </Text>
          <Text bold color="yellow">
            ⚠ Please verify the stack is fully deleted to avoid incurring costs.
          </Text>
          <Text dimColor> The deletion runs in the background via CloudFormation.</Text>
          <Text dimColor> Monitor progress in the AWS Console:</Text>
          <Text> </Text>
          <Text color="cyanBright"> {cfnLink}</Text>
          <Text> </Text>
          <Text bold color="magenta">
            {' '}
            Recommended commands:
          </Text>
          <Text> </Text>
          <Text dimColor> # Check stack status</Text>
          <Text color="cyan">
            {' '}
            aws cloudformation describe-stacks --stack-name {config.cdkStackName} --region {doneRegion} --query
            "Stacks[0].StackStatus" --output text
          </Text>
          <Text> </Text>
          <Text dimColor> # Wait for deletion to complete</Text>
          <Text color="cyan">
            {' '}
            aws cloudformation wait stack-delete-complete --stack-name {config.cdkStackName} --region {doneRegion}
          </Text>
          <Text> </Text>
          <Text dimColor> # Force delete if stuck</Text>
          <Text color="cyan">
            {' '}
            aws cloudformation delete-stack --stack-name {config.cdkStackName} --region {doneRegion}
          </Text>
        </BoxPanel>
        <Text> </Text>
        <SelectInput
          items={[{ label: config.doneBackLabel, value: 'back' as const }]}
          onSelect={() => navigate(config.routes.doneBack)}
          itemComponent={CyanItem}
        />
      </Box>
    );
  }

  // Error phase
  return (
    <Box flexDirection="column">
      <Banner />
      <BoxPanel title={chalk.bold.red('Teardown Error')} borderColor="red">
        {teardown.errorMessage.split('\n').map((line, i) => (
          <Text key={i} {...(i === 0 ? { bold: true, color: 'red' } : { dimColor: true })}>
            {line}
          </Text>
        ))}
      </BoxPanel>
      <Text> </Text>
      <SelectInput
        items={[{ label: config.errorBackLabel, value: 'back' as const }]}
        onSelect={() => navigate(config.routes.errorBack)}
        itemComponent={CyanItem}
      />
    </Box>
  );
}
