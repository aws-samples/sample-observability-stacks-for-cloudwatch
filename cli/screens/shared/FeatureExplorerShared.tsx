/**
 * Shared feature explorer screen — table of features with visit status.
 *
 * Consolidates FeatureExplorer, SecurityFeatureExplorer, and
 * AgenticaiFeatureExplorer into a single component driven by a per-stack
 * FeatureExplorerConfig (see cli/stacks.ts).
 */

import { useContext, useMemo } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import { StateContext } from '../../state-context.js';
import Table from '../../components/Table.js';
import Banner from '../../components/Banner.js';
import type { ScreenProps } from '../../types.js';
import type { FeatureExplorerConfig } from '../../stacks.js';
import CyanItem from '../../components/CyanItem.js';

interface FeatureExplorerSharedProps extends ScreenProps {
  onSelectFeature?: (index: number) => void;
  config: FeatureExplorerConfig;
}

export default function FeatureExplorerShared({ navigate, onSelectFeature, config }: FeatureExplorerSharedProps) {
  const { state } = useContext(StateContext);
  const { features, backScreen, cardScreen, progressSuffix, allDoneMessage, selectPrompt, tableColWidths } = config;

  const visitedCount = features.filter((f) => state.visited[f.key]).length;
  const total = features.length;
  const allVisited = visitedCount === total;

  const tableRows = useMemo(
    () => features.map((f, i) => [String(i + 1), f.name, state.visited[f.key] ? '[✓]' : '[ ]']),
    [state.visited, features],
  );

  const selectItems = useMemo(() => {
    const items = features.map((f, i) => {
      const prefix = state.visited[f.key] ? '[✓]' : '[ ]';
      return { label: `${prefix} ${f.name} (${f.shortDescription})`, value: String(i) };
    });
    items.push({ label: '← Back', value: 'back' });
    return items;
  }, [state.visited, features]);

  const handleSelect = (item: { label: string; value: string }) => {
    if (item.value === 'back') {
      navigate(backScreen);
      return;
    }
    const index = parseInt(item.value, 10);
    if (onSelectFeature) {
      onSelectFeature(index);
    }
    navigate(cardScreen);
  };

  return (
    <Box flexDirection="column">
      <Banner />
      <Box marginBottom={1}>
        <Text bold color="cyan">
          Progress:{' '}
        </Text>
        <Text bold color="green">
          {visitedCount}/{total}
        </Text>
        <Text bold color="cyan">
          {progressSuffix}
        </Text>
      </Box>
      {allVisited && (
        <Box marginBottom={1}>
          <Text bold color="green">
            {allDoneMessage}
          </Text>
        </Box>
      )}
      <Table headers={['#', 'Feature', 'Status']} rows={tableRows} colWidths={tableColWidths} />
      <Text> </Text>
      <Text dimColor>{selectPrompt}</Text>
      <Text> </Text>
      <SelectInput items={selectItems} onSelect={handleSelect} itemComponent={CyanItem} />
    </Box>
  );
}
