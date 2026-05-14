import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';

export interface EcommerceAlarmsProps {
  readonly authLambda: lambda.IFunction;
  readonly ordersLambda: lambda.IFunction;
}

export interface EcommerceAlarms {
  readonly paymentsLatencyAlarm: cloudwatch.Alarm;
  readonly gatewayFailureAlarm: cloudwatch.Alarm;
  readonly paymentsDeclineAlarm: cloudwatch.Alarm;
  readonly authLatencySpikeAlarm: cloudwatch.Alarm;
  readonly highLatencyCompositeAlarm: cloudwatch.CompositeAlarm;
  readonly authLatencyAnomalyAlarm: cloudwatch.Alarm;
  readonly ordersInvocationAnomalyAlarm: cloudwatch.Alarm;
  readonly throughputAlarm: cloudwatch.Alarm;
  readonly slaBreachCompositeAlarm: cloudwatch.CompositeAlarm;
  readonly authErrorSpikeAlarm: cloudwatch.Alarm;
}

export function createEcommerceAlarms(scope: Construct, props: EcommerceAlarmsProps): EcommerceAlarms {
  // ── CloudWatch Alarms ──

  // Payments High Latency Alarm (P99 > 1000ms)
  const paymentsLatencyAlarm = new cloudwatch.Alarm(scope, 'PaymentsLatencyAlarm', {
    alarmName: 'Ecommerce-Payments-HighLatency',
    alarmDescription: 'Payments service P99 latency exceeds 1000ms',
    metric: new cloudwatch.Metric({
      namespace: 'Microservices',
      metricName: 'Latency',
      dimensionsMap: { Service: 'payments', Action: 'process_payment' },
      statistic: 'p99',
      period: cdk.Duration.minutes(1),
    }),
    threshold: 1000,
    evaluationPeriods: 2,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // Payments Gateway Failure Rate Alarm (FailureCount Sum > 3)
  const gatewayFailureAlarm = new cloudwatch.Alarm(scope, 'PaymentsGatewayFailureAlarm', {
    alarmName: 'Ecommerce-Payments-GatewayFailureRate',
    alarmDescription: 'Payment gateway timeout failures exceed threshold — a gateway may be unhealthy',
    metric: new cloudwatch.Metric({
      namespace: 'Microservices',
      metricName: 'FailureCount',
      dimensionsMap: {
        Service: 'payments',
        Action: 'process_payment',
      },
      statistic: 'Sum',
      period: cdk.Duration.minutes(1),
    }),
    threshold: 2,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // Payments Decline Rate Alarm (DeclinedCount Sum > 5)
  const paymentsDeclineAlarm = new cloudwatch.Alarm(scope, 'PaymentsDeclineAlarm', {
    alarmName: 'Ecommerce-Payments-DeclineRate',
    alarmDescription: 'Payment decline count exceeds threshold — transactions are being rejected',
    metric: new cloudwatch.Metric({
      namespace: 'Microservices',
      metricName: 'DeclinedCount',
      dimensionsMap: {
        Service: 'payments',
        Action: 'process_payment',
      },
      statistic: 'Sum',
      period: cdk.Duration.minutes(1),
    }),
    threshold: 5,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // ── Auth Latency & Composite Alarms ──

  // Auth Latency - triggers during Phase 3 (alarm trigger) targeting auth service
  const authLatencySpikeAlarm = new cloudwatch.Alarm(scope, 'AuthLatencySpikeAlarm', {
    alarmName: 'Ecommerce-Auth-Latency',
    alarmDescription: 'Auth service latency spike detected',
    metric: new cloudwatch.Metric({
      namespace: 'Microservices',
      metricName: 'Latency',
      dimensionsMap: { Service: 'auth', Action: 'authenticate' },
      statistic: 'Average',
      period: cdk.Duration.minutes(1),
    }),
    threshold: 800,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // SLA Latency Composite - Auth OR Payments latency high
  const highLatencyCompositeAlarm = new cloudwatch.CompositeAlarm(scope, 'HighLatencyCompositeAlarm', {
    compositeAlarmName: 'Ecommerce-SLA-Latency',
    alarmDescription: 'One or more services experiencing high latency',
    alarmRule: cloudwatch.AlarmRule.anyOf(
      cloudwatch.AlarmRule.fromAlarm(authLatencySpikeAlarm, cloudwatch.AlarmState.ALARM),
      cloudwatch.AlarmRule.fromAlarm(paymentsLatencyAlarm, cloudwatch.AlarmState.ALARM),
    ),
  });

  // ── Anomaly Detection Alarms ──
  // CloudWatch anomaly-detection alarms and bands are computed from historical
  // data for the underlying metric; results are not immediately available after
  // deployment. It takes at least a few hours before any results are shown.

  // Auth Latency Anomaly Detection - using MathExpression with ANOMALY_DETECTION_BAND
  const authLatencyMetric = props.authLambda.metricDuration({
    statistic: 'Average',
    period: cdk.Duration.minutes(1),
  });

  const authLatencyAnomalyAlarm = new cloudwatch.Alarm(scope, 'AuthLatencyAnomalyAlarm', {
    alarmName: 'Ecommerce-Auth-LatencyAnomaly',
    alarmDescription: 'Auth Lambda latency is anomalous (outside 2 std deviations)',
    metric: new cloudwatch.MathExpression({
      expression: 'ANOMALY_DETECTION_BAND(m1, 2)',
      usingMetrics: { m1: authLatencyMetric },
      period: cdk.Duration.minutes(1),
    }),
    threshold: cloudwatch.Alarm.ANOMALY_DETECTION_NO_THRESHOLD,
    evaluationPeriods: 2,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_UPPER_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // Orders Invocation Anomaly Detection
  const ordersInvocationMetric = props.ordersLambda.metricInvocations({
    statistic: 'Sum',
    period: cdk.Duration.minutes(1),
  });

  const ordersInvocationAnomalyAlarm = new cloudwatch.Alarm(scope, 'OrdersInvocationAnomalyAlarm', {
    alarmName: 'Ecommerce-Orders-InvocationAnomaly',
    alarmDescription: 'Orders Lambda invocation count is anomalous',
    metric: new cloudwatch.MathExpression({
      expression: 'ANOMALY_DETECTION_BAND(m1, 2)',
      usingMetrics: { m1: ordersInvocationMetric },
      period: cdk.Duration.minutes(1),
    }),
    threshold: cloudwatch.Alarm.ANOMALY_DETECTION_NO_THRESHOLD,
    evaluationPeriods: 2,
    comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_LOWER_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // ── Console Output ──

  new cdk.CfnOutput(scope, 'AlarmsConsoleUrl', {
    value: `https://${cdk.Stack.of(scope).region}.console.aws.amazon.com/cloudwatch/home?region=${cdk.Stack.of(scope).region}#alarmsV2:`,
    description: 'CloudWatch Alarms Console URL',
  });

  // ── SLA Throughput & Composite Alarms ──

  // Transaction Throughput Alarm
  const throughputAlarm = new cloudwatch.Alarm(scope, 'ThroughputAlarm', {
    alarmName: 'Ecommerce-SLA-Transaction-Throughput',
    alarmDescription: 'Transaction throughput below SLA minimum',
    metric: props.ordersLambda.metricInvocations({ statistic: 'Sum', period: cdk.Duration.minutes(5) }),
    threshold: 10,
    evaluationPeriods: 3,
    comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  // SLA Composite Alarm
  const slaBreachCompositeAlarm = new cloudwatch.CompositeAlarm(scope, 'SLACompositeAlarm', {
    compositeAlarmName: 'Ecommerce-SLA-Breach-Composite',
    alarmDescription: 'SLA breach detected - latency, error rate, or throughput',
    alarmRule: cloudwatch.AlarmRule.anyOf(
      cloudwatch.AlarmRule.fromAlarm(highLatencyCompositeAlarm, cloudwatch.AlarmState.ALARM),
      cloudwatch.AlarmRule.fromAlarm(throughputAlarm, cloudwatch.AlarmState.ALARM),
      cloudwatch.AlarmRule.fromAlarm(gatewayFailureAlarm, cloudwatch.AlarmState.ALARM),
      cloudwatch.AlarmRule.fromAlarm(paymentsDeclineAlarm, cloudwatch.AlarmState.ALARM),
    ),
  });

  // ── Auth Error Alarm ──

  // Auth Error Spike - triggers during Phase 3 when identity provider is unavailable
  const authErrorSpikeAlarm = new cloudwatch.Alarm(scope, 'AuthErrorSpikeAlarm', {
    alarmName: 'Ecommerce-Auth-Error-Spike',
    alarmDescription: 'Spike in authentication service errors detected',
    metric: new cloudwatch.Metric({
      namespace: 'Microservices',
      metricName: 'ErrorCount',
      dimensionsMap: { Service: 'auth', Action: 'authenticate' },
      statistic: 'Sum',
      period: cdk.Duration.minutes(1),
    }),
    threshold: 5,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
  });

  return {
    paymentsLatencyAlarm,
    gatewayFailureAlarm,
    paymentsDeclineAlarm,
    authLatencySpikeAlarm,
    highLatencyCompositeAlarm,
    authLatencyAnomalyAlarm,
    ordersInvocationAnomalyAlarm,
    throughputAlarm,
    slaBreachCompositeAlarm,
    authErrorSpikeAlarm,
  };
}
