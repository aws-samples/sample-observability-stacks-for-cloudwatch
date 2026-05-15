/**
 * AgenticAI Invoke Agent screen — single-invocation agent interaction.
 * Lets users send a prompt to the deployed Bedrock AgentCore agent,
 * view the response, and invoke again or go back.
 */
import { useContext, useState, useMemo, useCallback } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import TextInput from 'ink-text-input';
import Spinner from 'ink-spinner';
import chalk from 'chalk';
import { StateContext } from '../state-context.js';
import BoxPanel from '../components/BoxPanel.js';
import Banner from '../components/Banner.js';
import * as aws from '../aws.js';
import type { ScreenProps } from '../types.js';
import CyanItem from '../components/CyanItem.js';

type Phase = 'input' | 'invoking' | 'result' | 'error';

export default function AgenticaiInvokeAgent({ navigate }: ScreenProps) {
  const { state } = useContext(StateContext);
  const region = state.agenticai_region;

  const [phase, setPhase] = useState<Phase>('input');
  const [prompt, setPrompt] = useState('');
  const [lastPrompt, setLastPrompt] = useState('');
  const [response, setResponse] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Build the runtime ARN from stack outputs
  const runtimeArn = useMemo(() => {
    const info = aws.getAgenticaiRuntimeInfo(region);
    if (!info.runtimeId || !info.accountId) return null;
    return `arn:aws:bedrock-agentcore:${region}:${info.accountId}:runtime/${info.runtimeName}`;
  }, [region]);

  const handleSubmit = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      if (!trimmed || !runtimeArn) return;

      setLastPrompt(trimmed);
      setPrompt('');
      setPhase('invoking');

      setTimeout(() => {
        const payload = { prompt: trimmed };
        const result = aws.invokeAgentRuntime(runtimeArn, payload, null, region);
        if (result.ok && result.response) {
          const agentText = result.response.response || result.response.error || JSON.stringify(result.response);
          setResponse(agentText);
          setPhase('result');
        } else {
          setErrorMsg(result.error || 'Unknown error invoking agent');
          setPhase('error');
        }
      }, 0);
    },
    [runtimeArn, region],
  );

  const afterResponseOptions = [
    { label: 'Invoke again', value: 'again' },
    { label: '← Back', value: 'back' },
  ];

  const handleAfterResponse = useCallback(
    (item: { value: string }) => {
      if (item.value === 'again') {
        setResponse('');
        setErrorMsg('');
        setPhase('input');
      } else {
        navigate('agenticai_menu');
      }
    },
    [navigate],
  );

  if (!runtimeArn) {
    return (
      <Box flexDirection="column">
        <Banner />
        <BoxPanel title={chalk.bold.cyan('Invoke Agent')} borderColor="cyan">
          <Text color="red"> Could not resolve agent runtime ARN. Is the AgenticAI stack deployed?</Text>
        </BoxPanel>
        <Text> </Text>
        <SelectInput
          items={[{ label: '← Back', value: 'back' }]}
          onSelect={() => navigate('agenticai_menu')}
          itemComponent={CyanItem}
        />
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <Banner />
      <BoxPanel title={chalk.bold.cyan('Invoke Agent')} borderColor="cyan">
        <Text> A sample AWS Support Agent powered by Amazon Bedrock AgentCore.</Text>
        <Text>
          {' '}
          Graph-based Strands agent: classifies queries, routes to sub-agents. Powered by Amazon Nova 2 Lite.
        </Text>
        <Text> For demonstration only — not for production use or real advice.</Text>
      </BoxPanel>

      {/* Input phase */}
      {phase === 'input' && (
        <Box flexDirection="column" marginTop={1}>
          <Box marginLeft={2}>
            <Text bold color="cyan">
              {'  Prompt: '}
            </Text>
            <TextInput value={prompt} onChange={setPrompt} onSubmit={handleSubmit} />
          </Box>
          <Text dimColor> Type your message and press Enter. Ctrl+C to exit.</Text>
        </Box>
      )}

      {/* Invoking phase */}
      {phase === 'invoking' && (
        <Box marginTop={1} marginLeft={2}>
          <Text color="cyan">
            {' '}
            <Spinner type="dots" /> Invoking agent...
          </Text>
        </Box>
      )}

      {/* Result phase */}
      {phase === 'result' && (
        <Box flexDirection="column" marginTop={1}>
          <Box flexDirection="column" marginLeft={2} marginBottom={1}>
            <Text bold color="cyan">
              {' '}
              You:
            </Text>
            <Text wrap="wrap"> {lastPrompt}</Text>
          </Box>
          <Box flexDirection="column" marginLeft={2} marginBottom={1}>
            <Text bold color="magenta">
              {' '}
              Agent:
            </Text>
            <Text wrap="wrap"> {response}</Text>
          </Box>
          <SelectInput items={afterResponseOptions} onSelect={handleAfterResponse} itemComponent={CyanItem} />
        </Box>
      )}

      {/* Error phase */}
      {phase === 'error' && (
        <Box flexDirection="column" marginTop={1}>
          <BoxPanel title="Error" borderColor="red">
            <Text color="red"> {errorMsg}</Text>
          </BoxPanel>
          <Text> </Text>
          <SelectInput items={afterResponseOptions} onSelect={handleAfterResponse} itemComponent={CyanItem} />
        </Box>
      )}
    </Box>
  );
}
