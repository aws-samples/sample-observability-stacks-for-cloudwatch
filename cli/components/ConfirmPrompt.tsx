import { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import type { ConfirmPromptProps } from '../types.js';

/**
 * Yes/No confirmation prompt component using Ink's useInput hook.
 *
 * Displays a message with (y/n) hint and calls onConfirm with the
 * boolean result when the user presses y or n. If a defaultValue is
 * provided, pressing Enter without y/n will use that default.
 */
export default function ConfirmPrompt({ message, defaultValue, onConfirm }: ConfirmPromptProps) {
  const [answered, setAnswered] = useState(false);

  const hint = defaultValue === true ? '(Y/n)' : defaultValue === false ? '(y/N)' : '(y/n)';

  useInput((input, key) => {
    if (answered) return;

    const lower = input.toLowerCase();

    if (lower === 'y') {
      setAnswered(true);
      onConfirm(true);
    } else if (lower === 'n') {
      setAnswered(true);
      onConfirm(false);
    } else if (key.return && defaultValue !== undefined) {
      setAnswered(true);
      onConfirm(defaultValue);
    }
  });

  return (
    <Box>
      <Text>
        <Text bold>{message}</Text>
        <Text> {hint} </Text>
      </Text>
    </Box>
  );
}
