import React from 'react';
import { Box, Text } from 'ink';
import type { TableProps } from '../types.js';

/**
 * Table renderer that replaces cli-table3 using Ink <Box> and <Text> primitives.
 *
 * Renders a bordered table with headers and rows. Column widths can be
 * specified explicitly via colWidths, or auto-calculated from content.
 */
export default function Table({ headers, rows, colWidths }: TableProps) {
  const widths = colWidths ?? computeColWidths(headers, rows);

  return (
    <Box flexDirection="column">
      <Row cells={headers} widths={widths} isHeader />
      <Separator widths={widths} />
      {rows.map((row, i) => (
        <Row key={i} cells={row} widths={widths} />
      ))}
    </Box>
  );
}

function Row({ cells, widths, isHeader = false }: { cells: string[]; widths: number[]; isHeader?: boolean }) {
  return (
    <Box>
      <Text color="cyan">│</Text>
      {cells.map((cell, i) => (
        <React.Fragment key={i}>
          <Box width={widths[i]} paddingX={1}>
            <Text bold={isHeader} color={isHeader ? 'cyan' : undefined}>
              {cell}
            </Text>
          </Box>
          <Text color="cyan">│</Text>
        </React.Fragment>
      ))}
    </Box>
  );
}

function Separator({ widths }: { widths: number[] }) {
  return (
    <Box>
      <Text color="cyan">├</Text>
      {widths.map((w, i) => (
        <React.Fragment key={i}>
          <Text color="cyan">{'─'.repeat(w)}</Text>
          <Text color="cyan">{i < widths.length - 1 ? '┼' : '┤'}</Text>
        </React.Fragment>
      ))}
    </Box>
  );
}

/**
 * Auto-calculate column widths based on the longest content in each column,
 * adding 2 for horizontal padding.
 */
function computeColWidths(headers: string[], rows: string[][]): number[] {
  return headers.map((header, i) => {
    const contentLengths = [header.length, ...rows.map((row) => (row[i] ?? '').length)];
    return Math.max(...contentLengths) + 2;
  });
}
