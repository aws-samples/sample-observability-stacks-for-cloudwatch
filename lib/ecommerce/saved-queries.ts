import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export function createEcommerceSavedQueries(scope: Construct): void {
  // ── Saved Queries ──

  // ── OPERATIONS ──

  // Top Users by Request Count
  new logs.CfnQueryDefinition(scope, 'TopUsersQuery_CWLI', {
    name: 'Ecommerce/Operations/TopUsersByRequests (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/users', '/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `fields @timestamp, user_id, service, action
        | filter ispresent(user_id)
        | stats count(*) as request_count by user_id
        | sort request_count desc
        | limit 20`,
  });

  new logs.CfnQueryDefinition(scope, 'TopUsersQuery_PPL', {
    name: 'Ecommerce/Operations/TopUsersByRequests (PPL)',
    queryLanguage: 'PPL',
    logGroupNames: ['/ecommerce/users', '/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `where isnotnull(user_id)
| stats count() as request_count by user_id
| sort - request_count
| head 20`,
  });

  new logs.CfnQueryDefinition(scope, 'TopUsersQuery_SQL', {
    name: 'Ecommerce/Operations/TopUsersByRequests (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/users', '/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `SELECT user_id, COUNT(*) as request_count
FROM \`logGroups(logGroupIdentifier: ['/ecommerce/users', '/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'])\`
WHERE user_id IS NOT NULL
GROUP BY user_id
ORDER BY request_count DESC
LIMIT 20`,
  });

  // Top Errors by Service
  new logs.CfnQueryDefinition(scope, 'TopErrorsQuery_CWLI', {
    name: 'Ecommerce/Operations/TopErrorsByService (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `fields @timestamp, service, action, level, error
        | filter level = "ERROR" or level = "WARN"
        | stats count(*) as error_count by service, action
        | sort error_count desc
        | limit 20`,
  });

  new logs.CfnQueryDefinition(scope, 'TopErrorsQuery_PPL', {
    name: 'Ecommerce/Operations/TopErrorsByService (PPL)',
    queryLanguage: 'PPL',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `where level = 'ERROR' or level = 'WARN'
| stats count() as error_count by service, action
| sort - error_count
| head 20`,
  });

  new logs.CfnQueryDefinition(scope, 'TopErrorsQuery_SQL', {
    name: 'Ecommerce/Operations/TopErrorsByService (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `SELECT service, action, COUNT(*) as error_count
FROM \`logGroups(logGroupIdentifier: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'])\`
WHERE level IN ('ERROR', 'WARN')
GROUP BY service, action
ORDER BY error_count DESC
LIMIT 20`,
  });

  // Slowest Requests by Latency
  new logs.CfnQueryDefinition(scope, 'SlowestRequestsQuery_CWLI', {
    name: 'Ecommerce/Operations/SlowestRequests (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `fields @timestamp, service, action, correlation_id, latency_ms
        | filter ispresent(latency_ms)
        | sort latency_ms desc
        | limit 50`,
  });

  // Service Health Overview
  new logs.CfnQueryDefinition(scope, 'ServiceHealthQuery_CWLI', {
    name: 'Ecommerce/Operations/ServiceHealth (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/users', '/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `fields @timestamp, service, level
| stats count(*) as total, 
        sum(level = "ERROR") as errors,
        sum(level = "WARN") as warnings,
        sum(level = "INFO") as info
  by service, bin(5m)
| sort @timestamp desc`,
  });

  // ── SECURITY ──

  // Auth Failures by User
  new logs.CfnQueryDefinition(scope, 'AuthRejectionsQuery_CWLI', {
    name: 'Ecommerce/Security/AuthRejections (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `fields @timestamp, user_id, reason
        | filter action = "auth_rejected"
        | stats count(*) as rejections by user_id, reason
        | sort rejections desc
        | limit 20`,
  });

  new logs.CfnQueryDefinition(scope, 'AuthRejectionsQuery_PPL', {
    name: 'Ecommerce/Security/AuthRejections (PPL)',
    queryLanguage: 'PPL',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `where action = 'auth_rejected'
| stats count() as rejections by user_id, reason
| sort - rejections
| head 20`,
  });

  new logs.CfnQueryDefinition(scope, 'AuthRejectionsQuery_SQL', {
    name: 'Ecommerce/Security/AuthRejections (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `SELECT user_id, reason, COUNT(*) as rejections
FROM \`/ecommerce/auth\`
WHERE action = 'auth_rejected'
GROUP BY user_id, reason
ORDER BY rejections DESC
LIMIT 20`,
  });

  new logs.CfnQueryDefinition(scope, 'AuthServiceErrorsQuery_CWLI', {
    name: 'Ecommerce/Security/AuthServiceErrors (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `fields @timestamp, user_id, reason, latency_ms
        | filter action = "auth_error"
        | stats count(*) as errors by user_id, reason
        | sort errors desc
        | limit 20`,
  });

  // ── BUSINESS ──

  // Payment Declines Analysis
  new logs.CfnQueryDefinition(scope, 'PaymentDeclinesQuery_CWLI', {
    name: 'Ecommerce/Business/PaymentDeclines (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `fields @timestamp, order_id, amount, correlation_id, decline_reason
        | filter action = "payment_declined"
        | stats count(*) as decline_count, sum(amount) as total_declined by decline_reason
        | sort decline_count desc`,
  });

  new logs.CfnQueryDefinition(scope, 'PaymentDeclinesQuery_PPL', {
    name: 'Ecommerce/Business/PaymentDeclines (PPL)',
    queryLanguage: 'PPL',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `where action = 'payment_declined'
| stats count() as decline_count, sum(amount) as total_declined by decline_reason
| sort - decline_count`,
  });

  new logs.CfnQueryDefinition(scope, 'PaymentDeclinesQuery_SQL', {
    name: 'Ecommerce/Business/PaymentDeclines (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `SELECT decline_reason, COUNT(*) as decline_count, SUM(amount) as total_declined
FROM \`/ecommerce/payments\`
WHERE action = 'payment_declined'
GROUP BY decline_reason
ORDER BY decline_count DESC`,
  });

  // Order Value Distribution
  new logs.CfnQueryDefinition(scope, 'OrderValueQuery_CWLI', {
    name: 'Ecommerce/Business/OrderValueDistribution (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/orders'],
    queryString: `fields @timestamp, order_id, user_id, total, item_count
        | filter action = "order_created"
        | stats avg(total) as avg_order, max(total) as max_order, min(total) as min_order, count(*) as order_count by bin(1h)
        | sort @timestamp desc`,
  });

  new logs.CfnQueryDefinition(scope, 'OrderValueQuery_SQL', {
    name: 'Ecommerce/Business/OrderValueStats (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/orders'],
    queryString: `SELECT 
  COUNT(*) as order_count,
  AVG(total) as avg_order,
  MAX(total) as max_order,
  MIN(total) as min_order,
  SUM(total) as total_revenue
FROM \`/ecommerce/orders\`
WHERE action = 'order_created'`,
  });

  // Payment Method Distribution
  new logs.CfnQueryDefinition(scope, 'PaymentMethodQuery_SQL', {
    name: 'Ecommerce/Business/PaymentMethodDistribution (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `SELECT 
  payment_method,
  COUNT(*) as transaction_count,
  SUM(amount) as total_amount,
  AVG(amount) as avg_amount
FROM \`/ecommerce/payments\`
WHERE status = 'completed'
GROUP BY payment_method
ORDER BY total_amount DESC`,
  });

  // Order Funnel Analysis
  new logs.CfnQueryDefinition(scope, 'OrderFunnelQuery_CWLI', {
    name: 'Ecommerce/Business/OrderFunnel (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `fields @timestamp, service, action
| stats count(*) as total by service, action
| sort service, action`,
  });

  // ── DEBUGGING ──

  // User Activity Trace
  new logs.CfnQueryDefinition(scope, 'UserActivityTraceQuery_CWLI', {
    name: 'Ecommerce/Debugging/UserActivityTrace (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: [
      '/ecommerce/users',
      '/ecommerce/auth',
      '/ecommerce/orders',
      '/ecommerce/payments',
      '/ecommerce/search',
    ],
    queryString: `fields @timestamp, service, action, user_id, correlation_id, level, @message
| filter user_id = "USER_ID"
| sort @timestamp asc
| limit 200`,
  });

  new logs.CfnQueryDefinition(scope, 'UserActivityTraceQuery_PPL', {
    name: 'Ecommerce/Debugging/UserActivityTrace (PPL)',
    queryLanguage: 'PPL',
    logGroupNames: ['/ecommerce/users', '/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `where user_id = 'USER_ID'
| fields @timestamp, service, action, correlation_id, level
| sort @timestamp
| head 200`,
  });

  // Correlation ID Trace
  new logs.CfnQueryDefinition(scope, 'CorrelationIdTraceQuery_CWLI', {
    name: 'Ecommerce/Debugging/CorrelationIdTrace (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: [
      '/ecommerce/users',
      '/ecommerce/auth',
      '/ecommerce/orders',
      '/ecommerce/payments',
      '/ecommerce/search',
    ],
    queryString: `fields @timestamp, service, action, user_id, correlation_id, level, latency_ms, @message
| filter correlation_id = "CORRELATION_ID"
| sort @timestamp asc`,
  });

  // User Correlation IDs
  new logs.CfnQueryDefinition(scope, 'UserCorrelationIdsQuery_CWLI', {
    name: 'Ecommerce/Debugging/UserCorrelationIds (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/users', '/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `fields @timestamp, user_id, correlation_id, service, action
| filter user_id = "USER_ID" and ispresent(correlation_id)
| stats earliest(@timestamp) as started, latest(@timestamp) as ended, count(*) as events by correlation_id
| sort started desc
| limit 50`,
  });

  // Gateway Health Over Time
  new logs.CfnQueryDefinition(scope, 'GatewayHealthOverTimeQuery_CWLI', {
    name: 'Ecommerce/Debugging/GatewayHealthOverTime (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `fields @timestamp, gateway, status, decline_reason
| filter action = "payment_processed" or action = "payment_failed" or action = "payment_declined"
| stats count(*) as total,
        sum(status = "completed") as success,
        sum(status = "failed") as error,
        sum(status = "declined") as declined
  by bin(1m), gateway`,
  });

  // Gateway Error Breakdown
  new logs.CfnQueryDefinition(scope, 'GatewayErrorBreakdownQuery_CWLI', {
    name: 'Ecommerce/Debugging/GatewayErrorBreakdown (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `fields gateway, status, decline_reason
| filter action = "payment_processed" or action = "payment_failed" or action = "payment_declined"
| stats count(*) as total,
        sum(status = "completed") as success,
        sum(status = "failed") as failed,
        sum(status = "declined") as declined,
        (sum(status = "failed") + sum(status = "declined")) / count(*) * 100 as failure_pct
  by gateway
| sort failure_pct desc`,
  });

  // Error Logs — raw error events per service for debugging
  new logs.CfnQueryDefinition(scope, 'PaymentErrorLogsQuery_CWLI', {
    name: 'Ecommerce/Debugging/PaymentErrors (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `fields @timestamp, level, action, message, gateway, decline_reason, order_id, user_id, latency_ms, correlation_id
| filter level = "ERROR" or level = "WARN"
| sort @timestamp desc
| limit 100`,
  });

  new logs.CfnQueryDefinition(scope, 'AuthServiceErrorLogsQuery_CWLI', {
    name: 'Ecommerce/Debugging/AuthServiceErrors (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `fields @timestamp, action, message, reason, user_id, latency_ms, correlation_id
| filter level = "ERROR"
| sort @timestamp desc
| limit 100`,
  });

  new logs.CfnQueryDefinition(scope, 'AuthRejectionLogsQuery_CWLI', {
    name: 'Ecommerce/Debugging/AuthRejections (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `fields @timestamp, action, message, reason, user_id, latency_ms, correlation_id
| filter level = "WARN"
| sort @timestamp desc
| limit 100`,
  });

  new logs.CfnQueryDefinition(scope, 'AuthRejectionReasonsQuery_CWLI', {
    name: 'Ecommerce/Debugging/AuthRejectionReasons (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `fields @timestamp, reason
| filter action = "auth_rejected"
| stats count(*) as rejections by bin(1m), reason`,
  });

  new logs.CfnQueryDefinition(scope, 'AuthErrorReasonsQuery_CWLI', {
    name: 'Ecommerce/Debugging/AuthErrorReasons (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth'],
    queryString: `fields @timestamp, reason
| filter action = "auth_error"
| stats count(*) as errors by bin(1m), reason`,
  });

  new logs.CfnQueryDefinition(scope, 'OrderErrorLogsQuery_CWLI', {
    name: 'Ecommerce/Debugging/OrderErrors (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/orders'],
    queryString: `fields @timestamp, level, action, message, order_id, user_id, correlation_id
| filter level = "ERROR" or level = "WARN"
| sort @timestamp desc
| limit 100`,
  });

  // ── CLOUDTRAIL ──

  new logs.CfnQueryDefinition(scope, 'CloudTrailErrorsQuery_CWLI', {
    name: 'Ecommerce/CloudTrail/Errors (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/cloudtrail'],
    queryString: `fields @timestamp, eventName, eventSource, errorCode, errorMessage, userIdentity.principalId
| filter ispresent(errorCode)
| sort @timestamp desc
| limit 50`,
  });

  new logs.CfnQueryDefinition(scope, 'CloudTrailAPIActivityQuery_CWLI', {
    name: 'Ecommerce/CloudTrail/APIActivity (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/cloudtrail'],
    queryString: `fields @timestamp, eventName, eventSource, awsRegion, sourceIPAddress, userAgent
| stats count(*) as api_calls by eventName, eventSource
| sort api_calls desc
| limit 50`,
  });

  // ── METRIC INSIGHTS ──

  // Payment Authorization Rates
  new logs.CfnQueryDefinition(scope, 'PaymentAuthorizationRatesQuery_CWLI', {
    name: 'Ecommerce/Business/PaymentAuthorizationRates (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `fields @timestamp, payment_method, gateway, status, amount
        | stats count(*) as total, 
                sum(status="completed") as success,
                sum(status="declined") as declined,
                avg(amount) as avg_amount
          by gateway, payment_method
        | sort total desc`,
  });

  // Latency Percentile Analysis
  new logs.CfnQueryDefinition(scope, 'LatencyPercentilesQuery_SQL', {
    name: 'Ecommerce/MetricInsights/LatencyPercentiles (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
    queryString: `SELECT 
  service, 
  action, 
  APPROX_PERCENTILE(latency_ms, 0.5) AS p50, 
  APPROX_PERCENTILE(latency_ms, 0.9) AS p90, 
  APPROX_PERCENTILE(latency_ms, 0.99) AS p99, 
  COUNT(*) AS sample_count
FROM \`logGroups(logGroupIdentifier: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'])\`
WHERE latency_ms IS NOT NULL
GROUP BY service, action
ORDER BY p99 DESC
LIMIT 50`,
  });

  // Error Rate Analysis by Service
  new logs.CfnQueryDefinition(scope, 'ErrorRateByServiceQuery_CWLI', {
    name: 'Ecommerce/MetricInsights/ErrorRateByService (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments', '/ecommerce/users'],
    queryString: `fields @timestamp, service, level
| filter ispresent(service) and service != ""
| stats count(*) as total_events, 
        sum(level = "ERROR" or level = "WARN") as error_count 
  by service, bin(5m)
| sort error_count desc
| limit 100`,
  });

  // Revenue by Payment Gateway
  new logs.CfnQueryDefinition(scope, 'RevenueByGatewayQuery_SQL', {
    name: 'Ecommerce/MetricInsights/RevenueByGateway (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `SELECT 
  gateway, 
  SUM(amount) AS total_revenue, 
  COUNT(*) AS transaction_count
FROM \`logGroups(logGroupIdentifier: ['/ecommerce/payments'])\`
WHERE action = 'payment_processed' AND status = 'completed' AND amount IS NOT NULL
GROUP BY gateway
ORDER BY total_revenue DESC
LIMIT 20`,
  });

  // Payment Success Rate by Payment Method
  new logs.CfnQueryDefinition(scope, 'PaymentSuccessRateQuery_CWLI', {
    name: 'Ecommerce/MetricInsights/PaymentSuccessRate (CWLI)',
    queryLanguage: 'CWLI',
    logGroupNames: ['/ecommerce/payments'],
    queryString: `fields @timestamp, payment_method, status, action
| filter action = "payment_processed" and ispresent(payment_method)
| stats count(*) as total_transactions,
        sum(status = "completed") as successful,
        sum(status = "declined") as declined,
        sum(status = "failed") as failed
  by payment_method
| sort total_transactions desc
| limit 20`,
  });

  // Checkout Flow Analysis - Trace correlation_id across service stages
  new logs.CfnQueryDefinition(scope, 'CheckoutFlowAnalysisQuery_SQL', {
    name: 'Ecommerce/MetricInsights/CheckoutFlowAnalysis (SQL)',
    queryLanguage: 'SQL',
    logGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments', '/ecommerce/users'],
    queryString: `SELECT 
  COUNT(DISTINCT CASE WHEN service = 'auth' THEN correlation_id END) AS auth_started, 
  COUNT(DISTINCT CASE WHEN service = 'orders' THEN correlation_id END) AS orders_created, 
  COUNT(DISTINCT CASE WHEN service = 'payments' AND status = 'completed' THEN correlation_id END) AS payments_completed, 
  COUNT(DISTINCT CASE WHEN service = 'payments' AND status IN ('declined', 'failed') THEN correlation_id END) AS payments_failed
FROM \`logGroups(logGroupIdentifier: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments', '/ecommerce/users'])\`
WHERE correlation_id IS NOT NULL AND action IN ('auth_success', 'auth_rejected', 'auth_error', 'order_created', 'payment_processed')
LIMIT 1`,
  });
}
