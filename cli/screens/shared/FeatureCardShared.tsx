/**
 * Shared FeatureCard screen — renders feature details, primary console link,
 * optional extraLinks + instructions, docs URL, and a "Mark as visited?" prompt.
 *
 * Parameterized by a FeatureCardConfig (see cli/stacks.tsx) so the same
 * component serves ecommerce, security, and agenticai stacks.
 */

import React, { useContext, useState } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import chalk from 'chalk';
import { StateContext } from '../../state-context.js';
import BoxPanel from '../../components/BoxPanel.js';
import ConfirmPrompt from '../../components/ConfirmPrompt.js';
import Banner from '../../components/Banner.js';
import type { ScreenProps, AppState } from '../../types.js';
import type { FeatureCardConfig } from '../../stacks.js';
import CyanItem from '../../components/CyanItem.js';

interface FeatureCardSharedProps extends ScreenProps {
  config: FeatureCardConfig;
  featureIndex?: number;
}

/** Default URL template resolver — only substitutes {region}. */
function defaultResolveUrl(template: string, region: string): string {
  return template.replace(/\{region\}/g, region);
}

export default function FeatureCardShared({ navigate, featureIndex = 0, config }: FeatureCardSharedProps) {
  const { state, updateState } = useContext(StateContext);
  const [justMarked, setJustMarked] = useState(false);

  const feature = config.features[featureIndex];
  const resolveUrl = config.resolveUrl ?? defaultResolveUrl;

  if (!feature) {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title="Error" borderColor="red">
          <Text color="red">Feature not found (index: {featureIndex})</Text>
        </BoxPanel>
        <Text> </Text>
        <SelectInput
          items={[{ label: config.backLabel, value: 'back' }]}
          onSelect={() => navigate(config.explorerScreen)}
          itemComponent={CyanItem}
        />
      </Box>
    );
  }

  const region = (state as AppState)[config.regionKey] || '';
  const primaryUrl = resolveUrl(feature.urlTemplate, region);
  const alreadyVisited = !!state.visited[feature.key];

  const handleConfirm = (mark: boolean) => {
    if (mark) {
      updateState({ visited: { ...state.visited, [feature.key]: true } });
      setJustMarked(true);
    } else {
      navigate(config.explorerScreen);
    }
  };

  return (
    <Box flexDirection="column">
      <Banner />
      <BoxPanel title={chalk.bold.magenta(feature.name)} borderColor="cyan">
        <Text>{feature.description}</Text>
      </BoxPanel>
      <Text> </Text>
      <Text bold color="cyan">
        {' '}
        Console:
      </Text>
      <Text color="cyanBright"> {primaryUrl}</Text>

      {feature.extraLinks &&
        feature.extraLinks.map((link, i) => (
          <React.Fragment key={`el-${i}`}>
            <Text> </Text>
            <Text>
              {' '}
              <Text bold color="cyan">
                {link.label}
              </Text>
              {link.description ? (
                <>
                  : <Text dimColor>{link.description}</Text>
                </>
              ) : null}
            </Text>
            <Text color="cyanBright"> {resolveUrl(link.urlTemplate, region)}</Text>
          </React.Fragment>
        ))}

      {feature.instructions &&
        feature.instructions.map((inst, i) => (
          <React.Fragment key={`inst-${i}`}>
            <Text> </Text>
            <Text>
              <Text bold color="cyan">
                {inst.title}:{' '}
              </Text>
              {inst.body}
            </Text>
          </React.Fragment>
        ))}

      {feature.docsUrl && (
        <>
          <Text> </Text>
          <Text bold color="cyan">
            {' '}
            Learn more:
          </Text>
          <Text color="cyanBright"> {feature.docsUrl}</Text>
        </>
      )}
      <Text> </Text>

      {alreadyVisited || justMarked ? (
        <Box flexDirection="column">
          <Text bold color="green">
            [✓] {justMarked ? 'Marked as visited!' : 'Already visited'}
          </Text>
          <Text> </Text>
          <SelectInput
            items={[{ label: config.backLabel, value: 'back' }]}
            onSelect={() => navigate(config.explorerScreen)}
            itemComponent={CyanItem}
          />
        </Box>
      ) : (
        <ConfirmPrompt message="Mark as visited?" defaultValue={true} onConfirm={handleConfirm} />
      )}
    </Box>
  );
}
