/**
 * Main menu screen — pure stack selector.
 *
 * Reads the 3 deployed booleans + regions from StateContext. Zero AWS calls
 * — state is reconciled ONCE at app startup by StateProvider, then kept
 * fresh mid-session by Deploy/Teardown side-effect writes.
 */

import { useContext, useMemo } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import chalk from 'chalk';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import type { ScreenProps, ScreenName, MenuItem } from '../types.js';
import CyanItem from '../components/CyanItem.js';

export function SelectorInfoPanel() {
  return (
    <BoxPanel borderColor="cyan">
      <Text>
        {' '}
        Amazon CloudWatch monitors your AWS resources and the applications you run on AWS in real time, and offers many
        tools to give you system-wide observability of your application performance, operational health, and resource
        utilization.
      </Text>
      <Text> Select a stack to deploy and explore CloudWatch features.</Text>
      <Text> </Text>
      <Text bold color="cyan">
        {' '}
        Available Stacks:
      </Text>
      <Text> </Text>
      <Text>
        {' '}
        •{' '}
        <Text bold color="magenta">
          Ecommerce Stack
        </Text>
        {'          '}
        Sample Ecommerce marketplace Application
      </Text>
      <Text>
        {' '}
        •{' '}
        <Text bold color="magenta">
          SecurityOps Stack
        </Text>
        {'        '}
        Security simulation with network and API monitoring
      </Text>
      <Text>
        {' '}
        •{' '}
        <Text bold color="magenta">
          AgenticAI Stack
        </Text>
        {'          '}
        Sample AWS Support Agent on Bedrock AgentCore
      </Text>
    </BoxPanel>
  );
}

export default function MainMenu({ navigate }: ScreenProps) {
  const { state, updateState } = useContext(StateContext);

  const menuItems: MenuItem[] = useMemo(() => {
    const ecomLabel = state.ecommerce_deployed ? chalk.green('[Deployed]') : chalk.dim('[Not deployed]');
    const secLabel = state.security_deployed ? chalk.green('[Deployed]') : chalk.dim('[Not deployed]');
    const agenticaiLabel = state.agenticai_deployed ? chalk.green('[Deployed]') : chalk.dim('[Not deployed]');
    return [
      { label: `Ecommerce Stack ${ecomLabel}`, value: 'ecommerce' },
      { label: `SecurityOps Stack ${secLabel}`, value: 'security' },
      { label: `AgenticAI Stack ${agenticaiLabel}`, value: 'agenticai' },
      { label: 'Exit', value: 'exit' },
    ];
  }, [state.ecommerce_deployed, state.security_deployed, state.agenticai_deployed]);

  const handleSelect = (item: MenuItem) => {
    if (item.value === 'exit') {
      navigate('exit' as ScreenName);
      return;
    }
    if (item.value === 'ecommerce') {
      if (state.ecommerce_deployed || state.region) {
        navigate('ecommerce_menu' as ScreenName);
      } else {
        updateState({ pending_region_stack: 'ecommerce' });
        navigate('region_select' as ScreenName);
      }
      return;
    }
    if (item.value === 'security') {
      if (state.security_deployed || state.security_region) {
        navigate('security_menu' as ScreenName);
      } else {
        updateState({ pending_region_stack: 'security' });
        navigate('region_select' as ScreenName);
      }
      return;
    }
    if (item.value === 'agenticai') {
      if (state.agenticai_deployed || state.agenticai_region) {
        navigate('agenticai_menu' as ScreenName);
      } else {
        updateState({ pending_region_stack: 'agenticai' });
        navigate('region_select' as ScreenName);
      }
      return;
    }
  };

  return (
    <Box flexDirection="column">
      <Banner />
      <SelectorInfoPanel />
      <Text> </Text>
      <Text dimColor> Use ↑↓ arrow keys to navigate, Enter to select</Text>
      <Text> </Text>
      <SelectInput items={menuItems} onSelect={handleSelect} itemComponent={CyanItem} />
    </Box>
  );
}
