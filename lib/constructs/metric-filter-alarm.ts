import * as cdk from 'aws-cdk-lib';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';

/**
 * Configuration properties for the {@link MetricFilterAlarm} construct.
 */
export interface MetricFilterAlarmProps {
  /** The log group to apply the metric filter to. */
  readonly logGroup: logs.ILogGroup;

  /** The filter pattern string used to match log events. */
  readonly filterPattern: string;

  /** The CloudWatch namespace for the emitted metric. */
  readonly metricNamespace: string;

  /** The name of the CloudWatch metric. */
  readonly metricName: string;

  /**
   * The value to emit when the filter pattern matches.
   *
   * @default '1'
   */
  readonly metricValue?: string;

  /**
   * The value emitted when no matching log events are found in a given period.
   *
   * @default 0
   */
  readonly defaultValue?: number;

  /** The name of the CloudWatch alarm. */
  readonly alarmName: string;

  /** A human-readable description of what the alarm detects. */
  readonly alarmDescription: string;

  /** The threshold value that triggers the alarm. */
  readonly threshold: number;

  /**
   * The evaluation period for the alarm metric.
   *
   * @default cdk.Duration.minutes(5)
   */
  readonly period?: cdk.Duration;

  /**
   * The number of consecutive periods the metric must breach the threshold.
   *
   * @default 1
   */
  readonly evaluationPeriods?: number;

  /**
   * The comparison operator for evaluating the metric against the threshold.
   *
   * @default cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD
   */
  readonly comparisonOperator?: cloudwatch.ComparisonOperator;

  /**
   * How to treat missing data points when evaluating the alarm.
   *
   * @default cloudwatch.TreatMissingData.NOT_BREACHING
   */
  readonly treatMissingData?: cloudwatch.TreatMissingData;
}

/**
 * A construct that creates a CloudWatch metric filter and a corresponding alarm.
 *
 * The metric filter extracts a numeric metric from log events matching the given pattern.
 * The alarm monitors that metric and transitions to ALARM state when the threshold is breached.
 */
export class MetricFilterAlarm extends Construct {
  public readonly metricFilter: logs.MetricFilter;
  public readonly alarm: cloudwatch.Alarm;

  constructor(scope: Construct, id: string, props: MetricFilterAlarmProps) {
    super(scope, id);

    this.metricFilter = new logs.MetricFilter(this, 'MetricFilter', {
      logGroup: props.logGroup,
      filterPattern: logs.FilterPattern.literal(props.filterPattern),
      metricNamespace: props.metricNamespace,
      metricName: props.metricName,
      metricValue: props.metricValue ?? '1',
      defaultValue: props.defaultValue ?? 0,
    });

    this.alarm = new cloudwatch.Alarm(this, 'Alarm', {
      alarmName: props.alarmName,
      alarmDescription: props.alarmDescription,
      metric: this.metricFilter.metric({
        statistic: 'Sum',
        period: props.period ?? cdk.Duration.minutes(5),
      }),
      threshold: props.threshold,
      evaluationPeriods: props.evaluationPeriods ?? 1,
      comparisonOperator: props.comparisonOperator ?? cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: props.treatMissingData ?? cloudwatch.TreatMissingData.NOT_BREACHING,
    });
  }
}
