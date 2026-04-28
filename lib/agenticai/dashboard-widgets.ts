import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';

export interface AgenticAIDashboardProps {
  readonly runtimeName: string;
  readonly spansInvocationFilterMetric: cloudwatch.Metric;
  readonly noInvocationsAlarm: cloudwatch.Alarm;
  readonly tokenUsageAlarm: cloudwatch.Alarm;
  readonly highCpuAlarm: cloudwatch.Alarm;
  readonly highMemoryAlarm: cloudwatch.Alarm;
  readonly spansLogGroupName: string;
  readonly canaryFailedAlarm: cloudwatch.Alarm;
  readonly canaryLatencyAlarm: cloudwatch.Alarm;
  readonly canarySuccessMetric: cloudwatch.Metric;
  readonly canaryDurationMetric: cloudwatch.Metric;
}

export function createAgenticAIDashboard(scope: Construct, props: AgenticAIDashboardProps): void {
  // ── Dashboard ──
  const dashboard = new cloudwatch.Dashboard(scope, 'AgentDashboard', {
    dashboardName: 'AgenticAI-Dashboard',
  });

  // ── Title ──
  dashboard.addWidgets(
    new cloudwatch.TextWidget({ markdown: '# 🤖 AWS Support Agent Dashboard', width: 24, height: 1 }),
  );

  // ── Key Counters ──
  const spansInvocationMetric = props.spansInvocationFilterMetric.with({
    statistic: 'Sum',
    period: cdk.Duration.minutes(15),
  });

  dashboard.addWidgets(
    new cloudwatch.SingleValueWidget({ title: 'Invocations (15m)', metrics: [spansInvocationMetric], width: 8 }),
    new cloudwatch.AlarmStatusWidget({
      title: 'Alarm Status',
      alarms: [props.noInvocationsAlarm, props.tokenUsageAlarm, props.highCpuAlarm, props.highMemoryAlarm],
      width: 16,
    }),
  );

  // ── EMF Metrics (bedrock-agentcore namespace) ──
  const emfNamespace = 'bedrock-agentcore';

  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '## 📊 AgentCore Runtime EMF Metrics',
      width: 24,
      height: 1,
    }),
  );

  // HTTP Server Duration & Active Requests
  const httpServerDuration = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},http.method,http.status_code,http.scheme,http.host,net.host.port,http.flavor,http.server_name} MetricName="http.server.duration"', 'Average', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });
  const httpServerActiveRequests = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},http.method,http.scheme,http.host,http.flavor,http.server_name} MetricName="http.server.active_requests"', 'Average', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'HTTP Server Duration (ms)',
      left: [httpServerDuration],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'HTTP Server Active Requests',
      left: [httpServerActiveRequests],
      width: 12,
    }),
  );

  // GenAI Client Operation Duration & Token Usage
  const genAiDuration = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},gen_ai.system,server.address,server.port,gen_ai.request.model,gen_ai.operation.name} MetricName="gen_ai.client.operation.duration"', 'Average', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });
  const genAiTokenInput = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},gen_ai.system,server.address,server.port,gen_ai.request.model,gen_ai.operation.name,gen_ai.token.type} MetricName="gen_ai.client.token.usage" gen_ai.token.type="input"', 'Sum', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });
  const genAiTokenOutput = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},gen_ai.system,server.address,server.port,gen_ai.request.model,gen_ai.operation.name,gen_ai.token.type} MetricName="gen_ai.client.token.usage" gen_ai.token.type="output"', 'Sum', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'GenAI Client Operation Duration (s)',
      left: [genAiDuration],
      width: 8,
    }),
    new cloudwatch.GraphWidget({
      title: 'GenAI Input Tokens',
      left: [genAiTokenInput],
      width: 8,
    }),
    new cloudwatch.GraphWidget({
      title: 'GenAI Output Tokens',
      left: [genAiTokenOutput],
      width: 8,
    }),
  );

  // System Resource Metrics
  const cpuUtilization = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},state,cpu} MetricName="system.cpu.utilization"', 'Average', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });
  const memoryUsage = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},state} MetricName="system.memory.usage"', 'Average', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });
  const memoryUtilization = new cloudwatch.MathExpression({
    expression: `SEARCH('{${emfNamespace},state} MetricName="system.memory.utilization"', 'Average', 300)`,
    label: '',
    period: cdk.Duration.minutes(5),
  });

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'CPU Utilization',
      left: [cpuUtilization],
      width: 8,
    }),
    new cloudwatch.GraphWidget({
      title: 'Memory Usage (bytes)',
      left: [memoryUsage],
      width: 8,
    }),
    new cloudwatch.GraphWidget({
      title: 'Memory Utilization',
      left: [memoryUtilization],
      width: 8,
    }),
  );
  // ── Latency & Time-to-First-Token ──
  dashboard.addWidgets(new cloudwatch.TextWidget({ markdown: '## ⏱️ Latency & Performance', width: 24, height: 1 }));
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Model Latency & Time-to-First-Token (ms)',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      view: cloudwatch.LogQueryVisualizationType.LINE,
      queryString: [
        'filter name = "chat" and scope.name = "strands.telemetry.tracer"',
        '| stats avg(attributes.gen_ai.server.request.duration) as avg_latency_ms,',
        '  avg(attributes.gen_ai.server.time_to_first_token) as avg_ttft_ms,',
        '  max(attributes.gen_ai.server.request.duration) as p100_latency_ms',
        '  by bin(5m)',
      ].join('\n'),
    }),
    new cloudwatch.LogQueryWidget({
      title: 'End-to-End Invocation Duration (ms)',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      view: cloudwatch.LogQueryVisualizationType.LINE,
      queryString: [
        'filter name = "POST /invocations"',
        '| stats avg(durationNano / 1000000) as avg_e2e_ms,',
        '  max(durationNano / 1000000) as max_e2e_ms,',
        '  min(durationNano / 1000000) as min_e2e_ms',
        '  by bin(5m)',
      ].join('\n'),
    }),
  );
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Time-to-First-Token (avg / min / max)',
      logGroupNames: [props.spansLogGroupName],
      width: 24,
      view: cloudwatch.LogQueryVisualizationType.LINE,
      queryString: [
        'filter name = "chat" and scope.name = "strands.telemetry.tracer"',
        '| stats avg(attributes.gen_ai.server.time_to_first_token) as avg_ttft_ms,',
        '  min(attributes.gen_ai.server.time_to_first_token) as min_ttft_ms,',
        '  max(attributes.gen_ai.server.time_to_first_token) as max_ttft_ms',
        '  by bin(5m)',
      ].join('\n'),
    }),
  );

  // ── Per-Invocation Detail Table ──
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Recent Invocations Detail (latency, tokens, model, TTFT)',
      logGroupNames: [props.spansLogGroupName],
      width: 24,
      queryString: [
        'fields @timestamp,',
        '  attributes.gen_ai.request.model as model,',
        '  attributes.gen_ai.server.request.duration as latency_ms,',
        '  attributes.gen_ai.server.time_to_first_token as ttft_ms,',
        '  attributes.gen_ai.usage.input_tokens as in_tokens,',
        '  attributes.gen_ai.usage.output_tokens as out_tokens,',
        '  attributes.gen_ai.usage.total_tokens as total_tokens,',
        '  traceId as trace',
        '| filter name = "chat" and scope.name = "strands.telemetry.tracer"',
        '| sort @timestamp desc',
        '| limit 30',
      ].join('\n'),
    }),
  );

  // ── Tool Calls ──
  dashboard.addWidgets(new cloudwatch.TextWidget({ markdown: '## 🔧 Tool Calls & Agent Loops', width: 24, height: 1 }));
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Tool Latency Over Time (avg / min / max ms)',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      view: cloudwatch.LogQueryVisualizationType.LINE,
      queryString: [
        'filter name like /execute_tool/',
        '| stats avg(durationNano / 1000000) as avg_ms,',
        '  max(durationNano / 1000000) as max_ms,',
        '  min(durationNano / 1000000) as min_ms',
        '  by bin(5m)',
      ].join('\n'),
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Event Loop Cycles Per Invocation',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      queryString: [
        'filter name = "execute_event_loop_cycle"',
        '| stats count(*) as cycles, sum(durationNano / 1000000) as total_loop_ms by traceId as trace',
        '| sort total_loop_ms desc',
        '| limit 15',
      ].join('\n'),
    }),
  );
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Tool Execution Detail (name, latency, status)',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      queryString: [
        'filter name like /execute_tool/',
        '| stats count(*) as calls,',
        '  avg(durationNano / 1000000) as avg_ms,',
        '  max(durationNano / 1000000) as max_ms,',
        '  min(durationNano / 1000000) as min_ms',
        '  by name as tool',
        '| sort calls desc',
      ].join('\n'),
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Recent Tool Calls (trace, tool, duration)',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      queryString: [
        'filter name like /execute_tool/',
        '| fields @timestamp, traceId as trace, name as tool,',
        '  durationNano / 1000000 as duration_ms,',
        '  status.code as status',
        '| sort @timestamp desc',
        '| limit 30',
      ].join('\n'),
    }),
  );

  // ── Per-Agent Breakdown ──
  dashboard.addWidgets(new cloudwatch.TextWidget({ markdown: '## 🤖 Per-Agent Breakdown', width: 24, height: 1 }));
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Invocations by Agent',
      logGroupNames: [props.spansLogGroupName],
      width: 8,
      view: cloudwatch.LogQueryVisualizationType.PIE,
      queryString: [
        'filter name like /invoke_agent/',
        '| stats count(*) as invocations by attributes.gen_ai.agent.name as agent',
        '| sort invocations desc',
      ].join('\n'),
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Agent Latency Over Time (ms)',
      logGroupNames: [props.spansLogGroupName],
      width: 8,
      view: cloudwatch.LogQueryVisualizationType.LINE,
      queryString: [
        'filter name like /invoke_agent/',
        '| stats avg(durationNano / 1000000) as avg_duration_ms',
        '  by attributes.gen_ai.agent.name as agent, bin(5m)',
      ].join('\n'),
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Token Usage by Agent Over Time',
      logGroupNames: [props.spansLogGroupName],
      width: 8,
      view: cloudwatch.LogQueryVisualizationType.LINE,
      queryString: [
        'filter name like /invoke_agent/',
        '| stats sum(attributes.gen_ai.usage.total_tokens) as tokens',
        '  by attributes.gen_ai.agent.name as agent, bin(5m)',
      ].join('\n'),
    }),
  );
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Agent Summary (invocations, latency, tokens)',
      logGroupNames: [props.spansLogGroupName],
      width: 24,
      queryString: [
        'filter name like /invoke_agent/',
        '| stats count(*) as invocations,',
        '  avg(durationNano / 1000000) as avg_duration_ms,',
        '  sum(attributes.gen_ai.usage.total_tokens) as total_tokens',
        '  by attributes.gen_ai.agent.name as agent',
        '| sort invocations desc',
      ].join('\n'),
    }),
  );

  // ── Invocation Analytics ──
  dashboard.addWidgets(new cloudwatch.TextWidget({ markdown: '## 👤 Invocation Analytics', width: 24, height: 1 }));
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Invocation Summary (tokens, latency, loops)',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      queryString: [
        'filter name = "chat" and scope.name = "strands.telemetry.tracer"',
        '| stats sum(attributes.gen_ai.usage.total_tokens) as total_tokens,',
        '  count() as invocations,',
        '  avg(durationNano / 1000000) as avg_duration_ms',
        '  by traceId as invocation',
        '| sort total_tokens desc',
        '| limit 20',
      ].join('\n'),
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Token Usage Per Invocation',
      logGroupNames: [props.spansLogGroupName],
      width: 12,
      queryString: [
        'fields @timestamp, attributes.gen_ai.usage.input_tokens as input_tokens,',
        '  attributes.gen_ai.usage.output_tokens as output_tokens,',
        '  attributes.gen_ai.usage.total_tokens as total_tokens,',
        '  attributes.gen_ai.request.model as model',
        '| filter name = "chat" and scope.name = "strands.telemetry.tracer"',
        '| sort @timestamp desc',
        '| limit 25',
      ].join('\n'),
    }),
  );

  // ── Synthetic Canary Health ──
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '## 🩺 Synthetic Canary Health',
      width: 24,
      height: 1,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.AlarmStatusWidget({
      title: 'Canary Alarms',
      alarms: [props.canaryFailedAlarm, props.canaryLatencyAlarm],
      width: 8,
    }),
    new cloudwatch.GraphWidget({
      title: 'Canary Success %',
      left: [props.canarySuccessMetric],
      width: 8,
    }),
    new cloudwatch.GraphWidget({
      title: 'Canary Duration (ms)',
      left: [props.canaryDurationMetric],
      width: 8,
    }),
  );
}
