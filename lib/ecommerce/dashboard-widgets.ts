import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import { Construct } from 'constructs';

export interface EcommerceDashboardProps {
  readonly authLambda: lambda.IFunction;
  readonly ordersLambda: lambda.IFunction;
  readonly paymentsLambda: lambda.IFunction;
  readonly usersLambda: lambda.IFunction;
  readonly auditLambda: lambda.IFunction;
  readonly searchLambda: lambda.IFunction;
  readonly authLogGroup: logs.ILogGroup;
  readonly ordersLogGroup: logs.ILogGroup;
  readonly paymentsLogGroup: logs.ILogGroup;
  readonly searchLogGroup: logs.ILogGroup;
  readonly phaseExecutionQueue: sqs.IQueue;
  readonly paymentsLatencyAlarm: cloudwatch.IAlarm;
  readonly gatewayFailureAlarm: cloudwatch.IAlarm;
  readonly paymentsDeclineAlarm: cloudwatch.IAlarm;
  readonly authLatencySpikeAlarm: cloudwatch.IAlarm;
  readonly authErrorSpikeAlarm: cloudwatch.IAlarm;
  readonly authLatencyAnomalyAlarm: cloudwatch.IAlarm;
  readonly ordersInvocationAnomalyAlarm: cloudwatch.IAlarm;
  readonly highLatencyCompositeAlarm: cloudwatch.IAlarm;
  readonly throughputAlarm: cloudwatch.IAlarm;
  readonly slaBreachCompositeAlarm: cloudwatch.IAlarm;
}

export function createEcommerceDashboard(scope: Construct, props: EcommerceDashboardProps): void {
  const dashboard = new cloudwatch.Dashboard(scope, 'MicroservicesDashboard', {
    dashboardName: 'EcommerceMarketplace-Dashboard',
  });

  // ── Section: Business Metrics ──────────────────────────────────
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '# 💰 Business Metrics',
      width: 24,
      height: 1,
    }),
  );

  // Single-value gauges for key business KPIs
  dashboard.addWidgets(
    new cloudwatch.SingleValueWidget({
      title: '🛒 Orders Placed',
      metrics: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'OrderCount',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Sum',
          period: cdk.Duration.minutes(5),
        }),
      ],
      width: 6,
      height: 4,
    }),
    new cloudwatch.SingleValueWidget({
      title: '💳 Payments Processed',
      metrics: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SuccessCount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          period: cdk.Duration.minutes(5),
        }),
      ],
      width: 6,
      height: 4,
    }),
    new cloudwatch.SingleValueWidget({
      title: '🔍 Searches',
      metrics: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SearchCount',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'Sum',
          period: cdk.Duration.minutes(5),
        }),
      ],
      width: 6,
      height: 4,
    }),
    new cloudwatch.SingleValueWidget({
      title: '🔐 Auth Requests',
      metrics: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SuccessCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          period: cdk.Duration.minutes(5),
        }),
      ],
      width: 6,
      height: 4,
    }),
  );

  // Revenue & Order Value
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Revenue Flow',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ProcessedAmount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Processed ($)',
          period: cdk.Duration.minutes(5),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'DeclinedAmount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Declined ($)',
          period: cdk.Duration.minutes(5),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Average Order Value',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'OrderValue',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Average',
          label: 'Avg Order ($)',
          period: cdk.Duration.minutes(5),
        }),
      ],
      width: 12,
    }),
  );

  // ── Section: Service-Wise Details ──────────────────────────────
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '# 📊 Service-Wise Details',
      width: 24,
      height: 1,
    }),
  );

  // ── Subsection: Search ──
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '## 🔍 Search',
      width: 24,
      height: 1,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Search Volume',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SearchCount',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'Sum',
          label: 'Searches',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Search Errors',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ErrorCount',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'Sum',
          label: 'Timeouts',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Search Latency P50/P99',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'p50',
          label: 'P50',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'p99',
          label: 'P99',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Search Results Per Query',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ResultCount',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'Average',
          label: 'Avg',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ResultCount',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'Minimum',
          label: 'Min',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ResultCount',
          dimensionsMap: { Service: 'search', Action: 'search' },
          statistic: 'Maximum',
          label: 'Max',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Search by Category',
      logGroupNames: [props.searchLogGroup.logGroupName],
      queryString: `fields @timestamp, category
| filter action = "search_executed"
| stats count(*) as searches by category
| sort searches desc`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.BAR,
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Search Error Log',
      logGroupNames: [props.searchLogGroup.logGroupName],
      queryString: `fields @timestamp, query, category, latency_ms, message
| filter level = "ERROR"
| sort @timestamp desc
| limit 20`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.TABLE,
    }),
  );

  // ── Subsection: Auth ──
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '## 🔐 Auth',
      width: 24,
      height: 1,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Auth Request Outcomes',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SuccessCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Success',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'RejectedCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Rejected (User)',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ErrorCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Errors (System)',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'BlockedCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Blocked',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Auth Error Rate (%)',
      left: [
        new cloudwatch.MathExpression({
          expression: '(errors / (successes + rejected + errors + blocked)) * 100',
          usingMetrics: {
            successes: new cloudwatch.Metric({
              namespace: 'Microservices',
              metricName: 'SuccessCount',
              dimensionsMap: { Service: 'auth', Action: 'authenticate' },
              statistic: 'Sum',
              period: cdk.Duration.minutes(1),
            }),
            rejected: new cloudwatch.Metric({
              namespace: 'Microservices',
              metricName: 'RejectedCount',
              dimensionsMap: { Service: 'auth', Action: 'authenticate' },
              statistic: 'Sum',
              period: cdk.Duration.minutes(1),
            }),
            errors: new cloudwatch.Metric({
              namespace: 'Microservices',
              metricName: 'ErrorCount',
              dimensionsMap: { Service: 'auth', Action: 'authenticate' },
              statistic: 'Sum',
              period: cdk.Duration.minutes(1),
            }),
            blocked: new cloudwatch.Metric({
              namespace: 'Microservices',
              metricName: 'BlockedCount',
              dimensionsMap: { Service: 'auth', Action: 'authenticate' },
              statistic: 'Sum',
              period: cdk.Duration.minutes(1),
            }),
          },
          label: 'Error Rate %',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Auth Latency P50/P99/Avg',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'p50',
          label: 'P50',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'p99',
          label: 'P99',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Average',
          label: 'Avg',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Auth Outcomes',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SuccessCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Success',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'RejectedCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Rejected',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ErrorCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Errors',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'BlockedCount',
          dimensionsMap: { Service: 'auth', Action: 'authenticate' },
          statistic: 'Sum',
          label: 'Blocked',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
      view: cloudwatch.GraphWidgetView.BAR,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Auth Rejection Reason Distribution',
      logGroupNames: [props.authLogGroup.logGroupName],
      queryString: `fields reason
| filter action = "auth_rejected"
| stats count(*) as total by reason
| sort total desc`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.BAR,
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Auth Service Errors Over Time',
      logGroupNames: [props.authLogGroup.logGroupName],
      queryString: `fields @timestamp, reason
| filter action = "auth_error"
| stats count(*) as errors by bin(1m), reason`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.LINE,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Recent Auth Service Errors',
      logGroupNames: [props.authLogGroup.logGroupName],
      queryString: `fields @timestamp, user_id, reason, latency_ms
| filter action = "auth_error"
| sort @timestamp desc
| limit 20`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.TABLE,
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Recent Auth Rejections',
      logGroupNames: [props.authLogGroup.logGroupName],
      queryString: `fields @timestamp, user_id, reason, latency_ms
| filter action = "auth_rejected"
| sort @timestamp desc
| limit 20`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.TABLE,
    }),
  );

  // ── Subsection: Orders ──
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '## 🛒 Orders',
      width: 24,
      height: 1,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Orders Created',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'OrderCount',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Sum',
          label: 'Orders',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Order Failures & Errors',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'FailureCount',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Sum',
          label: 'Failures',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ErrorCount',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Sum',
          label: 'Errors',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Order Value (Avg / Min / Max)',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'OrderValue',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Average',
          label: 'Avg',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'OrderValue',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Minimum',
          label: 'Min',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'OrderValue',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Maximum',
          label: 'Max',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Order Revenue Total',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'OrderValue',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Sum',
          label: 'Total Revenue',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Order Latency P50/P99',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'p50',
          label: 'P50',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'p99',
          label: 'P99',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Order Latency Avg',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'orders', Action: 'create_order' },
          statistic: 'Average',
          label: 'Avg Latency',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Order Failure Reasons',
      logGroupNames: [props.ordersLogGroup.logGroupName],
      queryString: `fields @timestamp, reason, action
| filter level = "ERROR" or level = "WARN"
| stats count(*) as failures by reason, action
| sort failures desc`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.BAR,
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Recent Order Errors',
      logGroupNames: [props.ordersLogGroup.logGroupName],
      queryString: `fields @timestamp, user_id, order_id, action, reason, latency_ms, level
| filter level = "ERROR" or level = "WARN"
| sort @timestamp desc
| limit 20`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.TABLE,
    }),
  );

  // ── Subsection: Payments ──
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '## 💳 Payments',
      width: 24,
      height: 1,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Payment Outcomes',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SuccessCount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Success',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'DeclinedCount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Declined',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'FailureCount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Failed',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Revenue: Processed vs Declined',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ProcessedAmount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Processed',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'DeclinedAmount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Declined',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Revenue Per Transaction',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ProcessedAmount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Average',
          label: 'Avg',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ProcessedAmount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Minimum',
          label: 'Min',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'ProcessedAmount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Maximum',
          label: 'Max',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Payment Latency P50/P99/Avg',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'p50',
          label: 'P50',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'p99',
          label: 'P99',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'Latency',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Average',
          label: 'Avg Latency',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Payment Gateway Usage',
      left: [
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'SuccessCount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Successful',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'DeclinedCount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Declined',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'Microservices',
          metricName: 'FailureCount',
          dimensionsMap: { Service: 'payments', Action: 'process_payment' },
          statistic: 'Sum',
          label: 'Failed',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
      stacked: true,
      view: cloudwatch.GraphWidgetView.TIME_SERIES,
    }),
  );
  // Gateway Health Over Time
  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Gateway Health Over Time',
      logGroupNames: [props.paymentsLogGroup.logGroupName],
      queryString: `fields @timestamp, gateway, status
| filter action = "payment_processed" or action = "payment_failed" or action = "payment_declined"
| stats count(*) as total,
        sum(status = "failed") as gateway_errors,
        sum(status = "declined") as declines
  by bin(1m), gateway`,
      width: 24,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.LINE,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Payment Decline Reasons',
      logGroupNames: [props.paymentsLogGroup.logGroupName],
      queryString: `fields @timestamp, decline_reason, gateway, status
| filter action = "payment_declined"
| stats count(*) as declines by decline_reason, gateway
| sort declines desc`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.BAR,
    }),
    new cloudwatch.LogQueryWidget({
      title: 'Recent Payment Errors',
      logGroupNames: [props.paymentsLogGroup.logGroupName],
      queryString: `fields @timestamp, gateway, order_id, amount, decline_reason, status, latency_ms
| filter level = "ERROR"
| sort @timestamp desc
| limit 20`,
      width: 12,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.TABLE,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.LogQueryWidget({
      title: 'Recent Payment Declines',
      logGroupNames: [props.paymentsLogGroup.logGroupName],
      queryString: `fields @timestamp, gateway, order_id, amount, decline_reason, payment_method, user_id
| filter action = "payment_declined" and level = "WARN"
| sort @timestamp desc
| limit 20`,
      width: 24,
      height: 6,
      view: cloudwatch.LogQueryVisualizationType.TABLE,
    }),
  );

  // ── Section: Infrastructure ────────────────────────────────────
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '# 🔧 Infrastructure',
      width: 24,
      height: 1,
    }),
  );

  // Lambda Invocations & Errors
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Lambda Invocations',
      left: [
        props.usersLambda.metricInvocations({ statistic: 'Sum' }),
        props.authLambda.metricInvocations({ statistic: 'Sum' }),
        props.ordersLambda.metricInvocations({ statistic: 'Sum' }),
        props.paymentsLambda.metricInvocations({ statistic: 'Sum' }),
        props.auditLambda.metricInvocations({ statistic: 'Sum' }),
        props.searchLambda.metricInvocations({ statistic: 'Sum' }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Lambda Errors',
      left: [
        props.usersLambda.metricErrors({ statistic: 'Sum' }),
        props.authLambda.metricErrors({ statistic: 'Sum' }),
        props.ordersLambda.metricErrors({ statistic: 'Sum' }),
        props.paymentsLambda.metricErrors({ statistic: 'Sum' }),
        props.auditLambda.metricErrors({ statistic: 'Sum' }),
        props.searchLambda.metricErrors({ statistic: 'Sum' }),
      ],
      width: 12,
    }),
  );

  // Lambda Duration
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Lambda Duration (Avg)',
      left: [
        props.usersLambda.metricDuration({ statistic: 'Average' }),
        props.authLambda.metricDuration({ statistic: 'Average' }),
        props.ordersLambda.metricDuration({ statistic: 'Average' }),
        props.paymentsLambda.metricDuration({ statistic: 'Average' }),
        props.auditLambda.metricDuration({ statistic: 'Average' }),
        props.searchLambda.metricDuration({ statistic: 'Average' }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Lambda Duration (P99)',
      left: [
        props.usersLambda.metricDuration({ statistic: 'p99' }),
        props.authLambda.metricDuration({ statistic: 'p99' }),
        props.ordersLambda.metricDuration({ statistic: 'p99' }),
        props.paymentsLambda.metricDuration({ statistic: 'p99' }),
        props.auditLambda.metricDuration({ statistic: 'p99' }),
        props.searchLambda.metricDuration({ statistic: 'p99' }),
      ],
      width: 12,
    }),
  );

  // SQS Queue depth + Lambda concurrent executions
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'SQS Queue Depth',
      left: [
        new cloudwatch.Metric({
          namespace: 'AWS/SQS',
          metricName: 'ApproximateNumberOfMessagesVisible',
          dimensionsMap: { QueueName: props.phaseExecutionQueue.queueName },
          statistic: 'Maximum',
          label: 'Messages Visible',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'AWS/SQS',
          metricName: 'ApproximateNumberOfMessagesNotVisible',
          dimensionsMap: { QueueName: props.phaseExecutionQueue.queueName },
          statistic: 'Maximum',
          label: 'In Flight',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'SQS Message Throughput',
      left: [
        new cloudwatch.Metric({
          namespace: 'AWS/SQS',
          metricName: 'NumberOfMessagesSent',
          dimensionsMap: { QueueName: props.phaseExecutionQueue.queueName },
          statistic: 'Sum',
          label: 'Sent',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'AWS/SQS',
          metricName: 'NumberOfMessagesReceived',
          dimensionsMap: { QueueName: props.phaseExecutionQueue.queueName },
          statistic: 'Sum',
          label: 'Received',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'AWS/SQS',
          metricName: 'NumberOfMessagesDeleted',
          dimensionsMap: { QueueName: props.phaseExecutionQueue.queueName },
          statistic: 'Sum',
          label: 'Deleted',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  // Lambda throttles and concurrent executions
  dashboard.addWidgets(
    new cloudwatch.GraphWidget({
      title: 'Lambda Throttles',
      left: [
        props.usersLambda.metricThrottles({ statistic: 'Sum' }),
        props.authLambda.metricThrottles({ statistic: 'Sum' }),
        props.ordersLambda.metricThrottles({ statistic: 'Sum' }),
        props.paymentsLambda.metricThrottles({ statistic: 'Sum' }),
        props.searchLambda.metricThrottles({ statistic: 'Sum' }),
      ],
      width: 12,
    }),
    new cloudwatch.GraphWidget({
      title: 'Lambda Concurrent Executions',
      left: [
        new cloudwatch.Metric({
          namespace: 'AWS/Lambda',
          metricName: 'ConcurrentExecutions',
          dimensionsMap: { FunctionName: props.usersLambda.functionName },
          statistic: 'Maximum',
          label: 'Users',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'AWS/Lambda',
          metricName: 'ConcurrentExecutions',
          dimensionsMap: { FunctionName: props.authLambda.functionName },
          statistic: 'Maximum',
          label: 'Auth',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'AWS/Lambda',
          metricName: 'ConcurrentExecutions',
          dimensionsMap: { FunctionName: props.ordersLambda.functionName },
          statistic: 'Maximum',
          label: 'Orders',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'AWS/Lambda',
          metricName: 'ConcurrentExecutions',
          dimensionsMap: { FunctionName: props.paymentsLambda.functionName },
          statistic: 'Maximum',
          label: 'Payments',
          period: cdk.Duration.minutes(1),
        }),
        new cloudwatch.Metric({
          namespace: 'AWS/Lambda',
          metricName: 'ConcurrentExecutions',
          dimensionsMap: { FunctionName: props.searchLambda.functionName },
          statistic: 'Maximum',
          label: 'Search',
          period: cdk.Duration.minutes(1),
        }),
      ],
      width: 12,
    }),
  );

  new cdk.CfnOutput(scope, 'DashboardUrl', {
    value: `https://${cdk.Stack.of(scope).region}.console.aws.amazon.com/cloudwatch/home?region=${cdk.Stack.of(scope).region}#dashboards:name=EcommerceMarketplace-Dashboard`,
    description: 'CloudWatch Dashboard URL',
  });

  // ── Section: Alarm Status ──────────────────────────────────────
  dashboard.addWidgets(
    new cloudwatch.TextWidget({
      markdown: '# 🚨 Alarm Status',
      width: 24,
      height: 1,
    }),
  );

  dashboard.addWidgets(
    new cloudwatch.AlarmStatusWidget({
      title: 'Service Alarms',
      alarms: [
        props.paymentsLatencyAlarm,
        props.gatewayFailureAlarm,
        props.paymentsDeclineAlarm,
        props.authLatencySpikeAlarm,
        props.authErrorSpikeAlarm,
      ],
      width: 8,
    }),
    new cloudwatch.AlarmStatusWidget({
      title: 'Composite & Anomaly Alarms',
      alarms: [props.authLatencyAnomalyAlarm, props.ordersInvocationAnomalyAlarm],
      width: 8,
    }),
    new cloudwatch.AlarmStatusWidget({
      title: 'SLA Alarms',
      alarms: [props.highLatencyCompositeAlarm, props.throughputAlarm, props.slaBreachCompositeAlarm],
      width: 8,
    }),
  );
}
