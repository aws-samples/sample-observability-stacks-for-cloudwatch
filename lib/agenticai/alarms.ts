import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';

export interface AgenticAIAlarmsProps {
  readonly invocationFilterMetric: cloudwatch.Metric;
  readonly stackName: string;
  readonly region: string;
}

export interface AgenticAIAlarms {
  readonly noInvocationsAlarm: cloudwatch.Alarm;
  readonly tokenUsageAlarm: cloudwatch.Alarm;
  readonly highCpuAlarm: cloudwatch.Alarm;
  readonly highMemoryAlarm: cloudwatch.Alarm;
  readonly inputTokenMetric: cloudwatch.Metric;
  readonly outputTokenMetric: cloudwatch.Metric;
}

export function createAgenticAIAlarms(scope: Construct, props: AgenticAIAlarmsProps): AgenticAIAlarms {
  // No invocations alarm
  const noInvocationsAlarm = new cloudwatch.Alarm(scope, 'NoInvocationsAlarm', {
    alarmName: `${props.stackName}-no-invocations`,
    alarmDescription: 'No agent invocations in 30 minutes',
    metric: props.invocationFilterMetric.with({ statistic: 'Sum', period: cdk.Duration.minutes(30) }),
    threshold: 1,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.BREACHING,
  });

  // Token usage alarm: uses a math expression to sum input + output tokens
  const inputTokenMetric = new cloudwatch.Metric({
    namespace: 'bedrock-agentcore',
    metricName: 'gen_ai.client.token.usage',
    dimensionsMap: {
      'gen_ai.token.type': 'input',
      'gen_ai.system': 'aws.bedrock',
      'gen_ai.operation.name': 'chat',
      'server.address': `bedrock-runtime.${props.region}.amazonaws.com`,
      'server.port': '443',
      'gen_ai.request.model': 'us.amazon.nova-2-lite-v1:0',
    },
    statistic: 'Sum',
    period: cdk.Duration.hours(1),
  });
  const outputTokenMetric = new cloudwatch.Metric({
    namespace: 'bedrock-agentcore',
    metricName: 'gen_ai.client.token.usage',
    dimensionsMap: {
      'gen_ai.token.type': 'output',
      'gen_ai.system': 'aws.bedrock',
      'gen_ai.operation.name': 'chat',
      'server.address': `bedrock-runtime.${props.region}.amazonaws.com`,
      'server.port': '443',
      'gen_ai.request.model': 'us.amazon.nova-2-lite-v1:0',
    },
    statistic: 'Sum',
    period: cdk.Duration.hours(1),
  });
  const tokenUsageAlarm = new cloudwatch.Alarm(scope, 'TokenUsageAlarm', {
    alarmName: `${props.stackName}-high-token-usage`,
    alarmDescription: 'Total token usage exceeds 1 million in 1 hour',
    metric: new cloudwatch.MathExpression({
      expression: 'input_tokens + output_tokens',
      usingMetrics: {
        input_tokens: inputTokenMetric,
        output_tokens: outputTokenMetric,
      },
      period: cdk.Duration.hours(1),
    }),
    threshold: 1000000,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // Runtime resource alarms
  const highCpuAlarm = new cloudwatch.Alarm(scope, 'HighCpuAlarm', {
    alarmName: `${props.stackName}-high-cpu`,
    alarmDescription: 'Runtime CPU utilization (user) exceeds 80%',
    metric: new cloudwatch.Metric({
      namespace: 'bedrock-agentcore',
      metricName: 'system.cpu.utilization',
      dimensionsMap: { state: 'user' },
      statistic: 'Average',
      period: cdk.Duration.minutes(5),
    }),
    threshold: 0.8,
    evaluationPeriods: 3,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  const highMemoryAlarm = new cloudwatch.Alarm(scope, 'HighMemoryAlarm', {
    alarmName: `${props.stackName}-high-memory`,
    alarmDescription: 'Runtime memory utilization exceeds 85%',
    metric: new cloudwatch.Metric({
      namespace: 'bedrock-agentcore',
      metricName: 'system.memory.utilization',
      dimensionsMap: { state: 'used' },
      statistic: 'Average',
      period: cdk.Duration.minutes(5),
    }),
    threshold: 0.85,
    evaluationPeriods: 3,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  return {
    noInvocationsAlarm,
    tokenUsageAlarm,
    highCpuAlarm,
    highMemoryAlarm,
    inputTokenMetric,
    outputTokenMetric,
  };
}
