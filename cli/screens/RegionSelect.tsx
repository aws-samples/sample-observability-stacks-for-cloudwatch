/**
 * RegionSelect screen — dedicated region input for whichever stack is being
 * configured. Reads `state.pending_region_stack` to know which stack; selector
 * sets it before navigating here. On submit, writes the region into the
 * corresponding *_region key and navigates to the stack's own menu.
 *
 * Calls aws.detectRegion() once on mount to pre-fill the input. This screen
 * isn't in the hot navigation path (only entered when a stack's region isn't
 * set yet), so the single AWS call is acceptable here.
 */

import { useContext, useState } from 'react';
import { Box, Text } from 'ink';
import TextInput from 'ink-text-input';
import chalk from 'chalk';
import * as aws from '../aws.js';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import type { ScreenProps, ScreenName } from '../types.js';

export default function RegionSelect({ navigate }: ScreenProps) {
  const { state, updateState } = useContext(StateContext);
  const [regionInput, setRegionInput] = useState(() => aws.detectRegion() || '');

  const target = state.pending_region_stack;

  // Safety: if someone lands here without a target set, bail back to main menu.
  if (!target) {
    navigate('main_menu' as ScreenName);
    return null;
  }

  const stackLabel =
    target === 'ecommerce' ? 'Ecommerce Stack' : target === 'security' ? 'SecurityOps Stack' : 'AgenticAI Stack';

  const handleSubmit = (value: string) => {
    const region = value.trim();
    if (!region || !/^[a-z]{2}(-[a-z]+)+-\d{1,2}$/.test(region)) return;
    if (target === 'ecommerce') {
      updateState({ region, pending_region_stack: null });
      navigate('ecommerce_menu' as ScreenName);
    } else if (target === 'security') {
      updateState({ security_region: region, pending_region_stack: null });
      navigate('security_menu' as ScreenName);
    } else {
      updateState({ agenticai_region: region, pending_region_stack: null });
      navigate('agenticai_menu' as ScreenName);
    }
  };

  return (
    <Box flexDirection="column">
      <Banner />
      <BoxPanel title={chalk.bold.cyan('Set Region')} borderColor="cyan">
        <Text> Enter the AWS region for the {stackLabel} deployment:</Text>
        <Text dimColor> Recommended Region: us-east-1</Text>
      </BoxPanel>
      <Text> </Text>
      <Box>
        <Text> Region: </Text>
        <TextInput value={regionInput} onChange={setRegionInput} onSubmit={handleSubmit} />
      </Box>
      <Text> </Text>
      <Text dimColor> Type a region (e.g. us-east-1) and press Enter</Text>
    </Box>
  );
}
