import * as cdk from 'aws-cdk-lib';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';
import { MetricFilterAlarm } from '../constructs/index.js';

export interface SecurityOpsAlarmsProps {
  readonly vpcFlowLogsLogGroup: logs.ILogGroup;
  readonly cloudTrailLogGroup: logs.ILogGroup;
  readonly orchestratorLogGroup: logs.ILogGroup;
  readonly networkScannerLogGroup: logs.ILogGroup;
}

export interface SecurityOpsAlarms {
  readonly portScanAlarm: cloudwatch.Alarm;
  readonly iamEscalationAlarm: cloudwatch.Alarm;
  readonly cleanupAlarm: cloudwatch.Alarm;
  readonly orchestratorErrorAlarm: cloudwatch.Alarm;
  readonly vpcRejectAlarm: cloudwatch.Alarm;
  readonly baselineGapAlarm: cloudwatch.Alarm;
  readonly portScanMetricFilter: logs.MetricFilter;
  readonly iamEscalationMetricFilter: logs.MetricFilter;
  readonly cleanupMetricFilter: logs.MetricFilter;
  readonly vpcRejectMetricFilter: logs.MetricFilter;
  readonly phaseExecutionMetricFilter: logs.MetricFilter;
  readonly injectedPhaseMetricFilter: logs.MetricFilter;
  readonly scanBytesMetricFilter: logs.MetricFilter;
}

export function createSecurityOpsAlarms(scope: Construct, props: SecurityOpsAlarmsProps): SecurityOpsAlarms {
  // Port scan detection via VPC flow logs
  const portScan = new MetricFilterAlarm(scope, 'PortScan', {
    logGroup: props.vpcFlowLogsLogGroup,
    filterPattern: '{ $.disposition = "Blocked" && $.connection_info.protocol_num = 6 && $.traffic.packets = 1 }',
    metricNamespace: 'SecurityOps',
    metricName: 'PortScanDetected',
    alarmName: 'SecurityOps-PortScanDetected',
    alarmDescription: 'VPC flow log detected >50 single-packet Denied TCP connections — possible port scanning',
    threshold: 50,
  });
  const portScanMetricFilter = portScan.metricFilter;
  const portScanAlarm = portScan.alarm;

  // IAM escalation attempts
  const iamEscalation = new MetricFilterAlarm(scope, 'IamEscalation', {
    logGroup: props.cloudTrailLogGroup,
    filterPattern:
      '{ $.api.service.name = "iam.amazonaws.com" && ($.api.operation = "CreateUser" || $.api.operation = "AttachUserPolicy" || $.api.operation = "CreateAccessKey" || $.api.operation = "PutUserPolicy") }',
    metricNamespace: 'SecurityOps',
    metricName: 'IamEscalationAttempts',
    alarmName: 'SecurityOps-IamEscalation',
    alarmDescription:
      'IAM write actions detected in CloudTrail — CreateUser, AttachUserPolicy, CreateAccessKey, or PutUserPolicy',
    threshold: 1,
  });
  const iamEscalationMetricFilter = iamEscalation.metricFilter;
  const iamEscalationAlarm = iamEscalation.alarm;

  // Anti-forensics attempts
  const cleanup = new MetricFilterAlarm(scope, 'Cleanup', {
    logGroup: props.cloudTrailLogGroup,
    filterPattern:
      '{ ($.api.operation = "DeleteLogGroup" || $.api.operation = "DeleteLogStream" || $.api.operation = "StopLogging" || $.api.operation = "DeleteTrail") }',
    metricNamespace: 'SecurityOps',
    metricName: 'CleanupAttempts',
    alarmName: 'SecurityOps-CleanupAttempt',
    alarmDescription:
      'Anti-forensics activity detected in CloudTrail — DeleteLogGroup, StopLogging, or DeleteTrail API calls',
    threshold: 1,
  });
  const cleanupMetricFilter = cleanup.metricFilter;
  const cleanupAlarm = cleanup.alarm;

  // Orchestrator errors
  const orchestratorError = new MetricFilterAlarm(scope, 'OrchestratorError', {
    logGroup: props.orchestratorLogGroup,
    filterPattern: '{ $.level = "ERROR" }',
    metricNamespace: 'SecurityOps',
    metricName: 'OrchestratorErrors',
    alarmName: 'SecurityOps-OrchestratorError',
    alarmDescription: 'Orchestrator Lambda logged an ERROR — executor invocation may have failed',
    threshold: 1,
  });
  const orchestratorErrorAlarm = orchestratorError.alarm;

  // VPC Flow Log: rejected connections
  const vpcReject = new MetricFilterAlarm(scope, 'VpcReject', {
    logGroup: props.vpcFlowLogsLogGroup,
    filterPattern: '{ $.disposition = "Blocked" }',
    metricNamespace: 'SecurityOps',
    metricName: 'VpcFlowRejects',
    alarmName: 'SecurityOps-VpcFlowRejects',
    alarmDescription: 'Spike in VPC flow log REJECT entries — possible port scanning or unauthorized access',
    threshold: 50,
  });
  const vpcRejectMetricFilter = vpcReject.metricFilter;
  const vpcRejectAlarm = vpcReject.alarm;

  // Phase execution counter — tracks each phase_started event by phase name
  const phaseExecutionMetricFilter = new logs.MetricFilter(scope, 'PhaseExecutionMetricFilter', {
    logGroup: props.orchestratorLogGroup,
    filterPattern: logs.FilterPattern.literal('{ $.message = "phase_started" }'),
    metricNamespace: 'SecurityOps',
    metricName: 'PhaseExecutions',
    metricValue: '1',
    defaultValue: 0,
  });

  // Injected phase counter — tracks user-triggered phase injections
  const injectedPhaseMetricFilter = new logs.MetricFilter(scope, 'InjectedPhaseMetricFilter', {
    logGroup: props.orchestratorLogGroup,
    filterPattern: logs.FilterPattern.literal('{ $.message = "skipping_requeue_injected" }'),
    metricNamespace: 'SecurityOps',
    metricName: 'InjectedPhaseExecutions',
    metricValue: '1',
    defaultValue: 0,
  });

  // Network scanner bytes transferred — tracks data volume per scan
  const scanBytesMetricFilter = new logs.MetricFilter(scope, 'ScanBytesMetricFilter', {
    logGroup: props.networkScannerLogGroup,
    filterPattern: logs.FilterPattern.literal('{ $.action = "scan_completed" && $.total_bytes_received > 0 }'),
    metricNamespace: 'SecurityOps',
    metricName: 'ScanBytesReceived',
    metricValue: '$.total_bytes_received',
    defaultValue: 0,
  });

  // ---- CloudWatch Alarms ----

  // Alarm: No baseline activity for 10 minutes (orchestrator may be stuck)
  const baselineGapAlarm = new cloudwatch.Alarm(scope, 'BaselineGapAlarm', {
    alarmName: 'SecurityOps-BaselineGap',
    alarmDescription: 'No baseline phase execution in 10 minutes — orchestrator loop may have stopped',
    metric: phaseExecutionMetricFilter.metric({
      statistic: 'Sum',
      period: cdk.Duration.minutes(10),
    }),
    threshold: 1,
    evaluationPeriods: 1,
    comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
    treatMissingData: cloudwatch.TreatMissingData.BREACHING,
  });

  return {
    portScanAlarm,
    iamEscalationAlarm,
    cleanupAlarm,
    orchestratorErrorAlarm,
    vpcRejectAlarm,
    baselineGapAlarm,
    portScanMetricFilter,
    iamEscalationMetricFilter,
    cleanupMetricFilter,
    vpcRejectMetricFilter,
    phaseExecutionMetricFilter,
    injectedPhaseMetricFilter,
    scanBytesMetricFilter,
  };
}
