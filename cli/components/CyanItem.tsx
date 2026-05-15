import { Text } from 'ink';

export default function CyanItem({ isSelected, label }: { isSelected?: boolean; label: string }) {
  return <Text color={isSelected ? 'cyanBright' : undefined}>{label}</Text>;
}
