import { Box, Text } from 'ink';
import type { BoxPanelProps } from '../types.js';

/**
 * Bordered panel component that renders a rounded-border box with optional title
 * and configurable border color using Ink's built-in Box primitives.
 *
 * Renders a rounded-border box with optional title and configurable border color.
 */
export default function BoxPanel({ children, title, borderColor = 'cyan' }: BoxPanelProps) {
  return (
    <Box
      flexDirection="column"
      borderStyle="round"
      borderColor={borderColor}
      paddingX={1}
      width={Math.min(process.stdout.columns || 100, 100)}
    >
      {title ? (
        <Box marginBottom={0}>
          <Text bold color={borderColor}>
            {title}
          </Text>
        </Box>
      ) : null}
      <Box flexDirection="column">{typeof children === 'string' ? <Text>{children}</Text> : children}</Box>
    </Box>
  );
}
