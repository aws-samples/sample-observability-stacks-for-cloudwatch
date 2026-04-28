/**
 * Shared stack menu — replaces the per-stack branches that used to live inside
 * MainMenu.tsx. Driven by a StackMenuConfig (see cli/stacks.tsx).
 *
 * Zero AWS calls in the render path. Reads deployed state + region directly
 * from StateContext. The "← Back to Stack Selection" item navigates to main_menu.
 */

import { useContext, useMemo } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import { StateContext } from '../../state-context.js';
import Banner from '../../components/Banner.js';
import type { ScreenProps, ScreenName, MenuItem } from '../../types.js';
import type { StackMenuConfig } from '../../stacks.js';
import CyanItem from '../../components/CyanItem.js';

const BACK_TO_SELECTOR = 'back_to_selector';

interface StackMenuSharedProps extends ScreenProps {
  config: StackMenuConfig;
}

export default function StackMenuShared({ navigate, config }: StackMenuSharedProps) {
  const { state } = useContext(StateContext);

  const menuItems: MenuItem[] = useMemo(() => {
    const opts = config.getOptions(state);
    opts.push({ label: config.backLabel, value: BACK_TO_SELECTOR });
    return opts;
  }, [config, state]);

  const handleSelect = (item: MenuItem) => {
    if (item.value === BACK_TO_SELECTOR) {
      navigate('main_menu' as ScreenName);
      return;
    }
    navigate(item.value as ScreenName);
  };

  return (
    <Box flexDirection="column">
      <Banner />
      {config.renderInfoPanel(state)}
      <Text> </Text>
      <Text dimColor> Use ↑↓ arrow keys to navigate, Enter to select</Text>
      <Text> </Text>
      <SelectInput items={menuItems} onSelect={handleSelect} itemComponent={CyanItem} />
    </Box>
  );
}
