import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import { Construct } from 'constructs';

export function createEcommerceContributorInsights(scope: Construct): void {
  // ── Contributor Insights Rules ──

  // Contributor Insight Rule: Top Users Making Requests
  new cloudwatch.CfnInsightRule(scope, 'TopUsersInsightRule', {
    ruleName: 'Ecommerce-TopUsers',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: {
        Name: 'CloudWatchLogRule',
        Version: 1,
      },
      LogGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.user_id'],
        Filters: [],
      },
      AggregateOn: 'Count',
    }),
  });

  // Contributor Insight Rule: Top Error-Producing Actions
  new cloudwatch.CfnInsightRule(scope, 'TopErrorsInsightRule', {
    ruleName: 'Ecommerce-TopErrors',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: {
        Name: 'CloudWatchLogRule',
        Version: 1,
      },
      LogGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.service', '$.action'],
        Filters: [
          {
            Match: '$.level',
            In: ['ERROR', 'WARN'],
          },
        ],
      },
      AggregateOn: 'Count',
    }),
  });

  // Contributor Insight Rule: Top Services by Request Volume
  new cloudwatch.CfnInsightRule(scope, 'TopServicesInsightRule', {
    ruleName: 'Ecommerce-TopServices',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: {
        Name: 'CloudWatchLogRule',
        Version: 1,
      },
      LogGroupNames: ['/ecommerce/auth', '/ecommerce/orders', '/ecommerce/payments', '/ecommerce/search'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.service'],
        Filters: [],
      },
      AggregateOn: 'Count',
    }),
  });

  // Top Sellers by Volume
  new cloudwatch.CfnInsightRule(scope, 'TopSellersInsightRule', {
    ruleName: 'Marketplace-TopSellers',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: { Name: 'CloudWatchLogRule', Version: 1 },
      LogGroupNames: ['/ecommerce/orders'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.seller_id'],
        ValueOf: '$.amount',
        Filters: [{ Match: '$.action', In: ['order_created'] }],
      },
      AggregateOn: 'Sum',
    }),
  });

  // Payment Decline Sources (user-side declines only)
  new cloudwatch.CfnInsightRule(scope, 'FailedPaymentSourcesRule', {
    ruleName: 'Payments-DeclineSources',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: { Name: 'CloudWatchLogRule', Version: 1 },
      LogGroupNames: ['/ecommerce/payments'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.payment_method', '$.decline_reason'],
        Filters: [{ Match: '$.status', In: ['declined'] }],
      },
      AggregateOn: 'Count',
    }),
  });

  // High-Traffic Categories
  new cloudwatch.CfnInsightRule(scope, 'HighTrafficCategoriesRule', {
    ruleName: 'Marketplace-HighTrafficCategories',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: { Name: 'CloudWatchLogRule', Version: 1 },
      LogGroupNames: ['/ecommerce/search'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.category'],
        Filters: [],
      },
      AggregateOn: 'Count',
    }),
  });

  // Payment Method Distribution
  new cloudwatch.CfnInsightRule(scope, 'PaymentMethodDistRule', {
    ruleName: 'Payments-MethodDistribution',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: { Name: 'CloudWatchLogRule', Version: 1 },
      LogGroupNames: ['/ecommerce/payments'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.payment_method'],
        ValueOf: '$.amount',
        Filters: [{ Match: '$.status', In: ['completed'] }],
      },
      AggregateOn: 'Sum',
    }),
  });

  // Payment Gateway Errors
  new cloudwatch.CfnInsightRule(scope, 'PaymentGatewayFailuresRule', {
    ruleName: 'Payments-GatewayErrors',
    ruleState: 'ENABLED',
    ruleBody: JSON.stringify({
      Schema: { Name: 'CloudWatchLogRule', Version: 1 },
      LogGroupNames: ['/ecommerce/payments'],
      LogFormat: 'JSON',
      Contribution: {
        Keys: ['$.gateway'],
        Filters: [{ Match: '$.status', In: ['failed'] }],
      },
      AggregateOn: 'Count',
    }),
  });
}
