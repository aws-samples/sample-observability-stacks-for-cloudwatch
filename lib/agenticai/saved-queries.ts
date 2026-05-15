import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface AgenticAISavedQueriesProps {
  spansLogGroupName: string;
  agentLogGroupName: string;
  stackName: string;
}

export function createAgenticAISavedQueries(scope: Construct, props: AgenticAISavedQueriesProps): void {
  new logs.CfnQueryDefinition(scope, 'QueryLatency', {
    name: `${props.stackName}/Runtime Logs/Invocation-Latency`,
    logGroupNames: [props.agentLogGroupName],
    queryString: `fields @timestamp, @message\n| filter @message like /Invocation completed successfully/\n| parse @message '"message": "Invocation completed successfully (*)"' as latency\n| sort @timestamp desc\n| limit 50`,
  });
  new logs.CfnQueryDefinition(scope, 'QueryToolUsage', {
    name: `${props.stackName}/Tools/Tool-Usage`,
    logGroupNames: [props.spansLogGroupName],
    queryString: `filter name like /^execute_tool/\n| fields @timestamp, name, durationNano / 1000000 as duration_ms, traceId as trace\n| sort @timestamp desc\n| limit 50`,
  });
  new logs.CfnQueryDefinition(scope, 'QueryModelIO', {
    name: `${props.stackName}/Runtime Logs/Model-Input-Output`,
    logGroupNames: [props.agentLogGroupName],
    queryString: `fields @timestamp, @message\n| filter @message like /gen_ai.system/\n| sort @timestamp desc\n| limit 30`,
  });

  // --- Spans-based Saved Queries ---
  new logs.CfnQueryDefinition(scope, 'QueryTokenUsage', {
    name: `${props.stackName}/Tokens/Token-Usage-Per-Invocation`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'fields @timestamp,',
      '  attributes.gen_ai.request.model as model,',
      '  attributes.gen_ai.usage.input_tokens as input_tokens,',
      '  attributes.gen_ai.usage.output_tokens as output_tokens,',
      '  attributes.gen_ai.usage.total_tokens as total_tokens,',
      '  traceId as trace',
      '| filter name = "chat" and scope.name = "strands.telemetry.tracer"',
      '| sort @timestamp desc',
      '| limit 50',
    ].join('\n'),
  });
  new logs.CfnQueryDefinition(scope, 'QuerySpanLatency', {
    name: `${props.stackName}/Traces/Span-Latency-TTFT`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'fields @timestamp,',
      '  attributes.gen_ai.server.request.duration as latency_ms,',
      '  attributes.gen_ai.server.time_to_first_token as ttft_ms,',
      '  attributes.gen_ai.request.model as model,',
      '  attributes.gen_ai.usage.total_tokens as tokens,',
      '  traceId as trace',
      '| filter name = "chat" and scope.name = "strands.telemetry.tracer"',
      '| sort @timestamp desc',
      '| limit 50',
    ].join('\n'),
  });
  // --- Additional Saved Queries ---
  new logs.CfnQueryDefinition(scope, 'QueryFailedSpans', {
    name: `${props.stackName}/Traces/Failed-Spans`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter status.code = "ERROR"',
      '| fields @timestamp, name, scope.name as scope,',
      '  durationNano / 1000000 as duration_ms,',
      '  status.message as error_msg,',
      '  traceId as trace',
      '| sort @timestamp desc',
      '| limit 50',
    ].join('\n'),
  });
  new logs.CfnQueryDefinition(scope, 'QueryInvocationSummary', {
    name: `${props.stackName}/Traces/Invocation-Summary`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name = "chat" and scope.name = "strands.telemetry.tracer"',
      '| stats sum(attributes.gen_ai.usage.total_tokens) as total_tokens,',
      '  sum(attributes.gen_ai.usage.input_tokens) as input_tokens,',
      '  sum(attributes.gen_ai.usage.output_tokens) as output_tokens,',
      '  count() as invocations,',
      '  avg(durationNano / 1000000) as avg_duration_ms',
      '  by traceId as invocation',
      '| sort total_tokens desc',
      '| limit 30',
    ].join('\n'),
  });

  // --- TTFT Saved Query ---
  new logs.CfnQueryDefinition(scope, 'QueryTTFT', {
    name: `${props.stackName}/Tokens/Time-To-First-Token`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name = "chat" and scope.name = "strands.telemetry.tracer"',
      '| stats avg(attributes.gen_ai.server.time_to_first_token) as avg_ttft_ms,',
      '  min(attributes.gen_ai.server.time_to_first_token) as min_ttft_ms,',
      '  max(attributes.gen_ai.server.time_to_first_token) as max_ttft_ms',
      '  by bin(5m)',
    ].join('\n'),
  });

  // --- Token Breakdown Saved Queries ---
  new logs.CfnQueryDefinition(scope, 'QueryTokenBreakdown', {
    name: `${props.stackName}/Tokens/Token-Breakdown`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name = "chat" and scope.name = "strands.telemetry.tracer"',
      '| stats sum(attributes.gen_ai.usage.input_tokens) as total_input,',
      '  sum(attributes.gen_ai.usage.output_tokens) as total_output,',
      '  sum(attributes.gen_ai.usage.input_tokens) * 1.0 / sum(attributes.gen_ai.usage.output_tokens) as input_output_ratio',
      '  by bin(5m)',
    ].join('\n'),
  });

  // --- Per-Agent Saved Queries ---
  new logs.CfnQueryDefinition(scope, 'QueryAgentSummary', {
    name: `${props.stackName}/Agents/Per-Agent-Summary`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name like /invoke_agent/',
      '| stats count(*) as invocations,',
      '  avg(durationNano / 1000000) as avg_duration_ms,',
      '  sum(attributes.gen_ai.usage.total_tokens) as total_tokens',
      '  by attributes.gen_ai.agent.name as agent',
      '| sort invocations desc',
    ].join('\n'),
  });
  new logs.CfnQueryDefinition(scope, 'QueryAgentTokensOverTime', {
    name: `${props.stackName}/Agents/Per-Agent-Tokens-Over-Time`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name like /invoke_agent/',
      '| stats sum(attributes.gen_ai.usage.total_tokens) as tokens',
      '  by attributes.gen_ai.agent.name as agent, bin(5m)',
    ].join('\n'),
  });

  // --- Tool Execution Saved Query ---
  new logs.CfnQueryDefinition(scope, 'QueryToolExecution', {
    name: `${props.stackName}/Tools/Tool-Execution-Stats`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name like /execute_tool/',
      '| stats count(*) as calls,',
      '  avg(durationNano / 1000000) as avg_ms,',
      '  max(durationNano / 1000000) as max_ms,',
      '  min(durationNano / 1000000) as min_ms',
      '  by name as tool',
      '| sort calls desc',
    ].join('\n'),
  });

  // --- Interactive / Exploratory Saved Queries ---
  new logs.CfnQueryDefinition(scope, 'QueryTraceById', {
    name: `${props.stackName}/Explore/Trace-By-ID (replace TRACE_ID)`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      '# Replace YOUR_TRACE_ID with an actual traceId from another query',
      'filter traceId = "YOUR_TRACE_ID"',
      '| fields @timestamp, name, durationNano / 1000000 as duration_ms,',
      '  spanId, parentSpanId, status.code as status,',
      '  scope.name as scope',
      '| sort @timestamp asc',
    ].join('\n'),
  });
  new logs.CfnQueryDefinition(scope, 'QueryRecentTraces', {
    name: `${props.stackName}/Explore/Recent-Traces-Overview`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name = "POST /invocations"',
      '| fields @timestamp,',
      '  durationNano / 1000000 as e2e_ms,',
      '  attributes.http.response.status_code as http_status,',
      '  traceId as trace',
      '| sort @timestamp desc',
      '| limit 20',
    ].join('\n'),
  });
  new logs.CfnQueryDefinition(scope, 'QuerySlowestInvocations', {
    name: `${props.stackName}/Explore/Slowest-Invocations`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name = "POST /invocations"',
      '| fields @timestamp,',
      '  durationNano / 1000000 as e2e_ms,',
      '  traceId as trace',
      '| sort e2e_ms desc',
      '| limit 20',
    ].join('\n'),
  });
  new logs.CfnQueryDefinition(scope, 'QueryHighTokenInvocations', {
    name: `${props.stackName}/Explore/High-Token-Invocations`,
    logGroupNames: [props.spansLogGroupName],
    queryString: [
      'filter name = "chat" and scope.name = "strands.telemetry.tracer"',
      '| fields @timestamp,',
      '  attributes.gen_ai.usage.total_tokens as total_tokens,',
      '  attributes.gen_ai.usage.input_tokens as in_tokens,',
      '  attributes.gen_ai.usage.output_tokens as out_tokens,',
      '  attributes.gen_ai.request.model as model,',
      '  traceId as trace',
      '| sort total_tokens desc',
      '| limit 20',
    ].join('\n'),
  });
}
