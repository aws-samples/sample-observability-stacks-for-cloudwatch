import { Text } from 'ink';

const SEPARATOR = '  ═══════════════════════════════════════════════════════════════════════════════════════';

/**
 * Banner component displayed at the top of every screen.
 */
export default function Banner() {
  return (
    <>
      <Text dimColor>{SEPARATOR}</Text>
      <Text bold color="cyan">
        {'                              AMAZON CLOUDWATCH'}
      </Text>
      <Text dimColor>{'                          Observability Sample Stacks'}</Text>
      <Text dimColor>{SEPARATOR}</Text>
      <Text> </Text>
    </>
  );
}
