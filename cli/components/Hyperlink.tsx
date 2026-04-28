/**
 * Terminal hyperlink component — cross-platform compatible.
 *
 * Renders a label and the full URL inline as a single <Text> element.
 * The URL is displayed after the label so terminals can auto-detect it
 * and make it clickable (Cmd+click on macOS, Ctrl+click on Linux/Windows).
 *
 * Returns a <Text> (not <Box>) so it can be safely nested inside other
 * <Text> elements without triggering Ink's nesting error.
 *
 * We intentionally avoid OSC 8 escape sequences because Ink's ANSI
 * processing corrupts them, and support varies widely across terminals.
 *
 * Usage: <Hyperlink url="https://example.com">Click here</Hyperlink>
 */

import { Text } from 'ink';

interface HyperlinkProps {
  url: string;
  children: string;
}

export default function Hyperlink({ url, children }: HyperlinkProps) {
  return (
    <Text>
      <Text bold color="cyan">
        {children}
      </Text>
      <Text color="cyanBright"> {url}</Text>
    </Text>
  );
}
