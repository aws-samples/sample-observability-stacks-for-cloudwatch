/**
 * Status screen — displays CloudFormation stack status in a table.
 */

import { useContext, useMemo } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import chalk from 'chalk';
import * as aws from '../aws.js';
import { CDK_STACK_NAME, SECURITY_CDK_STACK_NAME, AGENTICAI_CDK_STACK_NAME } from '../constants.js';
import { generateCfnLink } from '../links.js';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Table from '../components/Table.js';
import type { ScreenProps } from '../types.js';
import CyanItem from '../components/CyanItem.js';

const STATUS_COLORS: Record<string, string> = {
  CREATE_COMPLETE: 'green',
  UPDATE_COMPLETE: 'green',
  DELETE_COMPLETE: 'green',
  CREATE_IN_PROGRESS: 'yellow',
  UPDATE_IN_PROGRESS: 'yellow',
  DELETE_IN_PROGRESS: 'yellow',
  ROLLBACK_IN_PROGRESS: 'yellow',
  UPDATE_ROLLBACK_IN_PROGRESS: 'yellow',
  CREATE_FAILED: 'red',
  DELETE_FAILED: 'red',
  UPDATE_FAILED: 'red',
  ROLLBACK_COMPLETE: 'red',
  ROLLBACK_FAILED: 'red',
  UPDATE_ROLLBACK_COMPLETE: 'red',
};

function colorStatus(status: string): string {
  const color = STATUS_COLORS[status] || 'white';
  const fn = (chalk.bold as unknown as Record<string, ((text: string) => string) | undefined>)[color];
  return fn ? fn(status) : status;
}

const backItems = [{ label: '← Back to Main Menu', value: 'main_menu' as const }];

interface StatusProps extends ScreenProps {
  stackName?: string;
}

export default function Status({ navigate, stackName }: StatusProps) {
  const { state } = useContext(StateContext);

  const resolvedStackName = stackName || CDK_STACK_NAME;
  const region =
    resolvedStackName === AGENTICAI_CDK_STACK_NAME
      ? state.agenticai_region
      : resolvedStackName === SECURITY_CDK_STACK_NAME
        ? state.security_region
        : state.region;

  const cdkStatus = useMemo(() => aws.getStackStatus(resolvedStackName, region), [region, resolvedStackName]);

  const cfnLink = region ? generateCfnLink(region, resolvedStackName) : null;

  return (
    <Box flexDirection="column">
      <Text bold color="cyan">
        {' '}
        Deployment Status
      </Text>
      {cfnLink && (
        <Text dimColor>
          {' '}
          View in console:{' '}
          <Text bold color="cyan">
            {cfnLink}
          </Text>
        </Text>
      )}
      <Text> </Text>

      {!cdkStatus ? (
        <Box flexDirection="column">
          <BoxPanel title="Warning" borderColor="yellow">
            <Text bold color="yellow">
              Unable to retrieve stack status.
            </Text>
            <Text> </Text>
            <Text dimColor>The CloudFormation API call failed. This could mean:</Text>
            <Text dimColor> • No stack has been deployed yet</Text>
            <Text dimColor> • AWS credentials are not configured</Text>
            <Text dimColor> • The stack has been deleted</Text>
          </BoxPanel>
          <Text> </Text>
        </Box>
      ) : (
        <Box flexDirection="column">
          <Table headers={['Stack', 'Status', 'Resources']} rows={[[resolvedStackName, colorStatus(cdkStatus), '—']]} />
          <Text> </Text>
        </Box>
      )}

      <SelectInput items={backItems} onSelect={() => navigate('main_menu')} itemComponent={CyanItem} />
    </Box>
  );
}
