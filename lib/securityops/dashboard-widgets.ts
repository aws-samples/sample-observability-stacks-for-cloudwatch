import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';

export interface SecurityOpsDashboardProps {
  readonly portScanAlarm: cloudwatch.IAlarm;
  readonly iamEscalationAlarm: cloudwatch.IAlarm;
  readonly cleanupAlarm: cloudwatch.IAlarm;
  readonly orchestratorErrorAlarm: cloudwatch.IAlarm;
  readonly vpcRejectAlarm: cloudwatch.IAlarm;
  readonly baselineGapAlarm: cloudwatch.IAlarm;
  readonly portScanMetricFilter: logs.MetricFilter;
  readonly iamEscalationMetricFilter: logs.MetricFilter;
  readonly cleanupMetricFilter: logs.MetricFilter;
  readonly scanBytesMetricFilter: logs.MetricFilter;
  readonly phaseExecutionMetricFilter: logs.MetricFilter;
  readonly injectedPhaseMetricFilter: logs.MetricFilter;
  readonly vpcRejectMetricFilter: logs.MetricFilter;
  readonly networkScanner: lambda.IFunction;
  readonly apiCaller: lambda.IFunction;
  readonly orchestrator: lambda.IFunction;
  readonly orchestratorLogGroup: logs.ILogGroup;
  readonly vpcFlowLogsLogGroup: logs.ILogGroup;
  readonly cloudTrailLogGroup: logs.ILogGroup;
}

export function createSecurityOpsDashboard(scope: Construct, props: SecurityOpsDashboardProps): void {
  // ---- CloudWatch Dashboard ----
  const dashboard = new cloudwatch.Dashboard(scope, 'SecurityOpsDashboard', {
    dashboardName: 'SecurityOps-Dashboard',
    defaultInterval: cdk.Duration.hours(3),
  });

  // Alarm status overview
  dashboard.addWidgets(
    new cloudwatch.AlarmStatusWidget({
      title: 'Security Alarm Status',
      alarms: [
        props.portScanAlarm,
        props.iamEscalationAlarm,
        props.cleanupAlarm,
        props.orchestratorErrorAlarm,
        props.vpcRejectAlarm,
        props.baselineGapAlarm,
      ],
      width: 24,
      height: 3,
    }),
  );

  // ---- VPC Flow Logs Section ----
  dashboard.addWidgets(new cloudwatch.TextWidget({ markdown: '# VPC Flow Logs', width: 24, height: 1 }));

  // Attack phase metrics
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Port Scan Activity (Recon)',
      left: [props.portScanMetricFilter.metric({ statistic: 'Sum', period: cdk.Duration.minutes(1) })],
      width: 12,
      height: 6,
    }),
    new cloudwatch.GraphWidget({
      title: 'VPC Flow Rejects',
      left: [props.vpcRejectMetricFilter.metric({ statistic: 'Sum', period: cdk.Duration.minutes(1) })],
      width: 12,
      height: 6,
    }),
  );

  // Log Insights query widgets
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'VPC Flow — Denied Connections (Port Scan)',
      logGroupNames: [props.vpcFlowLogsLogGroup.logGroupName],
      queryLines: [
        'filter disposition = "Blocked" and connection_info.protocol_num = 6',
        'stats count(*) as blockedCount, count_distinct(dst_endpoint.port) as uniquePorts, sum(traffic.packets) as totalPackets, sum(traffic.bytes) as totalBytes by src_endpoint.ip, dst_endpoint.ip',
        'sort blockedCount desc',
        'limit 20',
      ],
      width: 12,
      height: 6,
    }),
  );

  // VPC Flow Log analysis
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'VPC Flow — Traffic by Disposition',
      view: cloudwatch.LogQueryVisualizationType.PIE,
      logGroupNames: [props.vpcFlowLogsLogGroup.logGroupName],
      queryLines: [
        'filter status_code = "OK"',
        'stats count(*) as flowCount, sum(traffic.packets) as totalPackets, sum(traffic.bytes) as totalBytes by disposition',
        'sort flowCount desc',
        'limit 10',
      ],
      width: 12,
      height: 6,
    }),
    // VPC Flow — baseline traffic
    new cloudwatch.LogQueryWidget({
      title: 'VPC Flow — Baseline Traffic (ports 80, 8443)',
      view: cloudwatch.LogQueryVisualizationType.LINE,
      logGroupNames: [props.vpcFlowLogsLogGroup.logGroupName],
      queryLines: [
        'filter (dst_endpoint.port in [80, 8443] or src_endpoint.port in [80, 8443]) and disposition = "Allowed" and connection_info.protocol_num = 6',
        'stats sum(traffic.bytes) as totalBytes, sum(traffic.packets) as totalPackets, count(*) as flows by bin(5m)',
        'sort bin asc',
      ],
      width: 12,
      height: 6,
    }),
  );

  // ---- CloudTrail Section ----
  dashboard.addWidgets(new cloudwatch.TextWidget({ markdown: '# CloudTrail', width: 24, height: 1 }));

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'IAM Escalation & Cleanup Attempts',
      left: [
        props.iamEscalationMetricFilter.metric({
          statistic: 'Sum',
          period: cdk.Duration.minutes(1),
          label: 'Escalation',
        }),
        props.cleanupMetricFilter.metric({ statistic: 'Sum', period: cdk.Duration.minutes(1), label: 'Cleanup' }),
      ],
      width: 12,
      height: 6,
    }),
    // CloudTrail analysis
    new cloudwatch.LogQueryWidget({
      title: 'CloudTrail — IAM Write Actions',
      logGroupNames: [props.cloudTrailLogGroup.logGroupName],
      queryLines: [
        'fields @timestamp, api.operation, actor.user.uid, src_endpoint.ip, status, activity_name, api.response.error, api.response.message',
        'filter api.service.name = "iam.amazonaws.com"',
        'filter api.operation in ["CreateUser", "AttachUserPolicy", "CreateAccessKey", "PutUserPolicy"]',
        'sort @timestamp desc',
        'limit 20',
      ],
      width: 12,
      height: 6,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'CloudTrail — Anti-Forensics Activity',
      logGroupNames: [props.cloudTrailLogGroup.logGroupName],
      queryLines: [
        'fields @timestamp, api.operation, api.service.name, actor.user.uid, src_endpoint.ip, status, api.response.error, api.response.message',
        'filter api.operation in ["DeleteLogGroup", "DeleteLogStream", "StopLogging", "DeleteTrail"]',
        'sort @timestamp desc',
        'limit 20',
      ],
      width: 12,
      height: 6,
    }),
    new cloudwatch.LogQueryWidget({
      title: 'CloudTrail — Security Group Changes',
      logGroupNames: [props.cloudTrailLogGroup.logGroupName],
      queryLines: [
        'fields @timestamp, api.operation, actor.user.uid, src_endpoint.ip, status, activity_name, api.response.error, api.response.message',
        'filter api.service.name = "ec2.amazonaws.com"',
        'filter api.operation in ["CreateSecurityGroup", "AuthorizeSecurityGroupIngress", "AuthorizeSecurityGroupEgress", "RevokeSecurityGroupIngress", "DeleteSecurityGroup"]',
        'sort @timestamp desc',
        'limit 100',
      ],
      width: 12,
      height: 6,
    }),
  );

  // ---- Infrastructure Section ----
  dashboard.addWidgets(new cloudwatch.TextWidget({ markdown: '# Infrastructure', width: 24, height: 1 }));

  // Lambda health
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Lambda Errors',
      left: [
        props.networkScanner.metricErrors({ period: cdk.Duration.minutes(1), label: 'NetworkScanner' }),
        props.apiCaller.metricErrors({ period: cdk.Duration.minutes(1), label: 'ApiCaller' }),
        props.orchestrator.metricErrors({ period: cdk.Duration.minutes(1), label: 'Orchestrator' }),
      ],
      width: 8,
      height: 6,
    }),
    new cloudwatch.GraphWidget({
      title: 'Lambda Duration (p99)',
      left: [
        props.networkScanner.metricDuration({
          statistic: 'p99',
          period: cdk.Duration.minutes(1),
          label: 'NetworkScanner',
        }),
        props.apiCaller.metricDuration({ statistic: 'p99', period: cdk.Duration.minutes(1), label: 'ApiCaller' }),
        props.orchestrator.metricDuration({ statistic: 'p99', period: cdk.Duration.minutes(1), label: 'Orchestrator' }),
      ],
      width: 8,
      height: 6,
    }),
    new cloudwatch.GraphWidget({
      title: 'Lambda Invocations',
      left: [
        props.networkScanner.metricInvocations({ period: cdk.Duration.minutes(1), label: 'NetworkScanner' }),
        props.apiCaller.metricInvocations({ period: cdk.Duration.minutes(1), label: 'ApiCaller' }),
        props.orchestrator.metricInvocations({ period: cdk.Duration.minutes(1), label: 'Orchestrator' }),
      ],
      width: 8,
      height: 6,
    }),
  );

  // Phase execution
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Simulation Phase Executions',
      left: [
        props.phaseExecutionMetricFilter.metric({
          statistic: 'Sum',
          period: cdk.Duration.minutes(1),
          label: 'All Phases',
        }),
      ],
      right: [
        props.injectedPhaseMetricFilter.metric({
          statistic: 'Sum',
          period: cdk.Duration.minutes(1),
          label: 'Injected (User)',
        }),
      ],
      width: 12,
      height: 6,
    }),
  );

  new cdk.CfnOutput(scope, 'DashboardUrl', {
    value: `https://${cdk.Stack.of(scope).region}.console.aws.amazon.com/cloudwatch/home?region=${cdk.Stack.of(scope).region}#dashboards:name=SecurityOps-Dashboard`,
    description: 'URL to the SecurityOps CloudWatch dashboard',
  });
}
