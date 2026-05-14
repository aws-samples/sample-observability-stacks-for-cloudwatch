import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as cr from 'aws-cdk-lib/custom-resources';
import { Construct } from 'constructs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { IndexedLogGroup, LambdaWithLogGroup, FifoQueueWithDlq, CloudTrailWithBucket } from './constructs/index.js';
import { createEcommerceSavedQueries } from './ecommerce/saved-queries.js';
import { createEcommerceDashboard } from './ecommerce/dashboard-widgets.js';
import { createEcommerceContributorInsights } from './ecommerce/contributor-insights.js';
import { createEcommerceAlarms } from './ecommerce/alarms.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class EcommerceMarketplaceSampleApplication extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Tag all resources in this stack
    cdk.Tags.of(this).add('Project', 'EcommerceMarketplace');

    const ecommerceCode = lambda.Code.fromAsset(path.join(__dirname, '../app/ecommerce'));

    const cfnResponseLayer = new lambda.LayerVersion(this, 'CfnResponseLayer', {
      code: lambda.Code.fromAsset(path.join(__dirname, '../app/shared')),
      compatibleRuntimes: [lambda.Runtime.PYTHON_3_14],
      description: 'Shared cfnresponse helper for Custom Resource Lambdas',
    });

    const authConstruct = new LambdaWithLogGroup(this, 'Auth', {
      functionName: 'ecommerce-auth',
      handler: 'auth_handler.handler',
      code: ecommerceCode,
      logGroupName: '/ecommerce/auth',
      fieldIndexDefinitions: {
        service: { type: 'FACET' },
        level: { type: 'FACET' },
        action: { type: 'FACET' },
      },
    });
    const authLambda = authConstruct.lambdaFunction;
    const authLogGroup = authConstruct.logGroup;

    const ordersConstruct = new LambdaWithLogGroup(this, 'Orders', {
      functionName: 'ecommerce-orders',
      handler: 'orders_handler.handler',
      code: ecommerceCode,
      logGroupName: '/ecommerce/orders',
      fieldIndexDefinitions: {
        service: { type: 'FACET' },
        level: { type: 'FACET' },
        action: { type: 'FACET' },
      },
    });
    const ordersLambda = ordersConstruct.lambdaFunction;
    const ordersLogGroup = ordersConstruct.logGroup;

    const paymentsConstruct = new LambdaWithLogGroup(this, 'Payments', {
      functionName: 'ecommerce-payments',
      handler: 'payments_handler.handler',
      code: ecommerceCode,
      logGroupName: '/ecommerce/payments',
      fieldIndexDefinitions: {
        service: { type: 'FACET' },
        level: { type: 'FACET' },
        action: { type: 'FACET' },
        gateway: { type: 'FACET' },
        payment_method: { type: 'FACET' },
        status: { type: 'FACET' },
      },
    });
    const paymentsLambda = paymentsConstruct.lambdaFunction;
    const paymentsLogGroup = paymentsConstruct.logGroup;

    // Audit Log Group - INFREQUENT ACCESS for bulky compliance logs
    const auditLogGroupConstruct = new IndexedLogGroup(this, 'AuditLogGroup', {
      logGroupName: '/ecommerce/audit',
      retention: logs.RetentionDays.SEVEN_YEARS,
      logGroupClass: logs.LogGroupClass.INFREQUENT_ACCESS,
    });
    const auditLogGroup = auditLogGroupConstruct.logGroup;

    // Search
    const searchConstruct = new LambdaWithLogGroup(this, 'Search', {
      functionName: 'ecommerce-search',
      handler: 'search_handler.handler',
      code: ecommerceCode,
      logGroupName: '/ecommerce/search',
      fieldIndexDefinitions: {
        service: { type: 'FACET' },
        level: { type: 'FACET' },
        action: { type: 'FACET' },
        category: { type: 'FACET' },
      },
    });
    const searchLambda = searchConstruct.lambdaFunction;
    const searchLogGroup = searchConstruct.logGroup;

    // CloudTrail + S3 Bucket
    const cloudTrailConstruct = new CloudTrailWithBucket(this, 'CloudTrail', {
      trailName: 'ecommerce-trail',
      bucketName: `ecommerce-cloudtrail-${this.account}-${this.region}`,
      logGroupName: '/ecommerce/cloudtrail',
    });
    const cloudTrailLogGroup = cloudTrailConstruct.logGroup;
    const trailBucket = cloudTrailConstruct.bucket;

    // SQS FIFO Queue for Sequential Phase Execution
    const phaseQueueConstruct = new FifoQueueWithDlq(this, 'PhaseExecution', {
      queueNamePrefix: 'ecommerce-phase-execution',
      visibilityTimeout: cdk.Duration.minutes(8),
      retentionPeriod: cdk.Duration.days(1),
    });
    const phaseExecutionQueue = phaseQueueConstruct.queue;
    const phaseExecutionDLQ = phaseQueueConstruct.deadLetterQueue;

    // Audit Lambda - generates bulky compliance logs
    const auditLambda = new lambda.Function(this, 'AuditLambda', {
      functionName: 'ecommerce-audit',
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'audit_handler.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../app/ecommerce')),
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      logGroup: auditLogGroup,
    });

    const usersConstruct = new LambdaWithLogGroup(this, 'Users', {
      functionName: 'ecommerce-users',
      handler: 'users_handler.handler',
      code: ecommerceCode,
      logGroupName: '/ecommerce/users',
      fieldIndexDefinitions: {
        service: { type: 'FACET' },
        level: { type: 'FACET' },
        action: { type: 'FACET' },
      },
      timeout: cdk.Duration.minutes(7),
      reservedConcurrentExecutions: 2,
      environment: {
        AUTH_FUNCTION_NAME: authLambda.functionName,
        ORDERS_FUNCTION_NAME: ordersLambda.functionName,
        PAYMENTS_FUNCTION_NAME: paymentsLambda.functionName,
        AUDIT_FUNCTION_NAME: auditLambda.functionName,
        SEARCH_FUNCTION_NAME: searchLambda.functionName,
        PHASE_QUEUE_URL: phaseExecutionQueue.queueUrl,
      },
    });
    const usersLambda = usersConstruct.lambdaFunction;
    const usersLogGroup = usersConstruct.logGroup;

    // Add SQS FIFO trigger to Users Lambda
    // Batch size 1 = strictly sequential execution within the message group
    usersLambda.addEventSource(
      new lambdaEventSources.SqsEventSource(phaseExecutionQueue, {
        batchSize: 1, // Process one message at a time
        enabled: true,
      }),
    );

    // Allow intentional recursive loop: Lambda → SQS → Lambda
    const recursiveLoopConfig = new cr.AwsCustomResource(this, 'AllowRecursiveLoop', {
      onCreate: {
        service: 'Lambda',
        action: 'putFunctionRecursionConfig',
        parameters: {
          FunctionName: usersLambda.functionName,
          RecursiveLoop: 'Allow',
        },
        physicalResourceId: cr.PhysicalResourceId.of('allow-recursive-loop'),
      },
      onUpdate: {
        service: 'Lambda',
        action: 'putFunctionRecursionConfig',
        parameters: {
          FunctionName: usersLambda.functionName,
          RecursiveLoop: 'Allow',
        },
        physicalResourceId: cr.PhysicalResourceId.of('allow-recursive-loop'),
      },
      policy: cr.AwsCustomResourcePolicy.fromStatements([
        new iam.PolicyStatement({
          actions: ['lambda:PutFunctionRecursionConfig'],
          resources: [usersLambda.functionArn],
        }),
      ]),
    });
    recursiveLoopConfig.node.addDependency(usersLambda);

    // Grant Users Lambda permission to invoke other Lambdas
    authLambda.grantInvoke(usersLambda);
    ordersLambda.grantInvoke(usersLambda);
    paymentsLambda.grantInvoke(usersLambda);
    auditLambda.grantInvoke(usersLambda);
    searchLambda.grantInvoke(usersLambda);

    // Grant Users Lambda permission to send messages (for continuous loop)
    phaseExecutionQueue.grantSendMessages(usersLambda);

    // ── Queue Seeder ──
    // Lambda to seed the queue with phase messages
    const queueSeederLambda = new lambda.Function(this, 'QueueSeederLambda', {
      functionName: 'ecommerce-queue-seeder',
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'queue_seeder.handler',
      timeout: cdk.Duration.seconds(30),
      code: lambda.Code.fromAsset(path.join(__dirname, '../app/ecommerce')),
      layers: [cfnResponseLayer],
    });

    // Grant seeder Lambda permission to send messages to the queue
    phaseExecutionQueue.grantSendMessages(queueSeederLambda);

    // Define the phases to run on deployment
    // Seed only 1 message for initialization
    // Lambda re-queues 1 message after each phase, keeping the queue shallow
    const phasesConfig = [{ phase: 1, duration_seconds: 25 }];

    // Custom Resource to seed the queue on deployment
    const queueSeeder = new cdk.CustomResource(this, 'QueueSeeder', {
      serviceToken: queueSeederLambda.functionArn,
      properties: {
        QueueUrl: phaseExecutionQueue.queueUrl,
        PhasesConfig: JSON.stringify(phasesConfig),
      },
    });

    // Ensure queue seeder runs after the Users Lambda event source is configured
    queueSeeder.node.addDependency(usersLambda);

    // Outputs
    new cdk.CfnOutput(this, 'UsersLambdaName', {
      value: usersLambda.functionName,
      description: 'Users Lambda function name - invoke this to start simulation',
    });

    new cdk.CfnOutput(this, 'PhaseQueueUrl', {
      value: phaseExecutionQueue.queueUrl,
      description: 'SQS FIFO Queue URL - send phase messages here for sequential execution',
    });

    new cdk.CfnOutput(this, 'PhaseQueueArn', {
      value: phaseExecutionQueue.queueArn,
      description: 'SQS FIFO Queue ARN',
    });

    new cdk.CfnOutput(this, 'PhaseDLQUrl', {
      value: phaseExecutionDLQ.queueUrl,
      description: 'Dead Letter Queue URL for failed phase executions',
    });

    // ── SNS Topic for Alarm Notifications ──
    const alarmNotificationTopic = new sns.Topic(this, 'AlarmNotificationTopic', {
      topicName: 'ecommerce-alarm-notifications',
      displayName: 'Ecommerce Alarm Notifications',
    });

    new cdk.CfnOutput(this, 'AlarmNotificationTopicArn', {
      value: alarmNotificationTopic.topicArn,
      description: 'SNS Topic ARN for alarm email notifications',
    });

    // ── SNS Cleanup Lambda ──
    const snsCleanupLambda = new lambda.Function(this, 'SnsCleanupLambda', {
      functionName: 'ecommerce-sns-cleanup',
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'sns_cleanup.handler',
      timeout: cdk.Duration.seconds(60),
      code: lambda.Code.fromAsset(path.join(__dirname, '../app/ecommerce')),
      layers: [cfnResponseLayer],
    });

    // Grant permissions for the cleanup Lambda
    snsCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['sns:ListSubscriptionsByTopic', 'sns:Unsubscribe'],
        resources: [alarmNotificationTopic.topicArn],
      }),
    );
    snsCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['cloudwatch:DescribeAlarms', 'cloudwatch:PutMetricAlarm'],
        resources: [
          `arn:aws:cloudwatch:${this.region}:${this.account}:alarm:Ecommerce-Auth-Error-Spike`,
          `arn:aws:cloudwatch:${this.region}:${this.account}:alarm:Ecommerce-Auth-Latency`,
        ],
      }),
    );

    const snsCleanup = new cdk.CustomResource(this, 'SnsCleanup', {
      serviceToken: snsCleanupLambda.functionArn,
      properties: {
        TopicArn: alarmNotificationTopic.topicArn,
        AlarmNames: JSON.stringify(['Ecommerce-Auth-Error-Spike', 'Ecommerce-Auth-Latency']),
      },
    });

    // Cleanup must run BEFORE the topic is deleted
    snsCleanup.node.addDependency(alarmNotificationTopic);

    new cdk.CfnOutput(this, 'CloudTrailBucketName', {
      value: trailBucket.bucketName,
      description: 'S3 bucket for CloudTrail logs',
    });

    new cdk.CfnOutput(this, 'CloudTrailLogGroupOutput', {
      value: cloudTrailLogGroup.logGroupName,
      description: 'CloudWatch Log Group for CloudTrail',
    });

    // Deep Links - Quick access to specific AWS console pages
    new cdk.CfnOutput(this, 'AuditLogGroupUrl', {
      value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#logsV2:log-groups/log-group/${encodeURIComponent(auditLogGroup.logGroupName)}`,
      description: 'Audit Log Group (Infrequent Access) - Compliance logs',
    });

    new cdk.CfnOutput(this, 'AllLogGroupsUrl', {
      value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#logsV2:log-groups$3FlogGroupNameFilter$3Decommerce`,
      description: 'All Ecommerce Log Groups - View all service logs',
    });

    new cdk.CfnOutput(this, 'SavedQueriesUrl', {
      value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#logsV2:logs-insights$3FqueryDetail$3D$257E$2528end$257E0$257Estart$257E-3600$257EtimeType$257E$2527RELATIVE$257Eunit$257E$2527seconds$257EeditorString$257E$2527$257Esource$257E$2528$2529$2529`,
      description: 'Saved Queries - Pre-built Log Insights queries',
    });

    new cdk.CfnOutput(this, 'PhaseQueueConsoleUrl', {
      value: `https://${this.region}.console.aws.amazon.com/sqs/v3/home?region=${this.region}#/queues/${encodeURIComponent(phaseExecutionQueue.queueUrl)}`,
      description: 'Phase Execution Queue - Monitor phase messages',
    });

    new cdk.CfnOutput(this, 'CloudTrailInsightsUrl', {
      value: `https://${this.region}.console.aws.amazon.com/cloudtrailv2/home?region=${this.region}#/insights`,
      description: 'CloudTrail Insights - Unusual API activity detection',
    });

    // ── Saved Queries ──
    createEcommerceSavedQueries(this);

    // ── Contributor Insights ──
    createEcommerceContributorInsights(this);

    // ── Alarms ──
    const alarms = createEcommerceAlarms(this, { authLambda, ordersLambda });

    // ── Stack Cleanup Custom Resource ──

    const cleanupLambdaLogGroup = new logs.LogGroup(this, 'CleanupLambdaLogGroup', {
      logGroupName: '/aws/lambda/ecommerce-stack-cleanup',
      retention: logs.RetentionDays.ONE_DAY,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const stackCleanupLambda = new lambda.Function(this, 'StackCleanupLambda', {
      functionName: 'ecommerce-stack-cleanup',
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'stack_cleanup.handler',
      timeout: cdk.Duration.minutes(14),
      logGroup: cleanupLambdaLogGroup,
      loggingFormat: lambda.LoggingFormat.JSON,
      systemLogLevelV2: lambda.SystemLogLevel.WARN,
      code: lambda.Code.fromAsset(path.join(__dirname, '../app/ecommerce')),
      layers: [cfnResponseLayer],
    });
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['logs:DeleteLogGroup', 'logs:DescribeLogGroups'],
        resources: [
          `arn:aws:logs:${this.region}:${this.account}:log-group:/ecommerce/*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/ecommerce-*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/EcommerceMarketplaceSam*`,
        ],
      }),
    );

    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['logs:DescribeLogGroups'],
        resources: ['*'],
      }),
    );

    // SQS purge permission
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['sqs:PurgeQueue'],
        resources: [phaseExecutionQueue.queueArn],
      }),
    );

    // Lambda list event source mappings
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['lambda:ListEventSourceMappings'],
        resources: ['*'],
      }),
    );
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['lambda:UpdateEventSourceMapping'],
        resources: [`arn:aws:lambda:${this.region}:${this.account}:event-source-mapping:*`],
        conditions: {
          StringEquals: {
            'lambda:FunctionArn': [usersLambda.functionArn],
          },
        },
      }),
    );
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['lambda:GetFunction', 'lambda:PutFunctionConcurrency'],
        resources: [
          usersLambda.functionArn,
          authLambda.functionArn,
          ordersLambda.functionArn,
          paymentsLambda.functionArn,
          auditLambda.functionArn,
          searchLambda.functionArn,
        ],
      }),
    );

    const stackCleanup = new cdk.CustomResource(this, 'StackCleanup', {
      serviceToken: stackCleanupLambda.functionArn,
      properties: {
        QueueUrl: phaseExecutionQueue.queueUrl,
        OrchestratorFunctionName: usersLambda.functionName,
      },
    });

    // During deletion, CFN deletes in reverse dependency order.
    // cleanup CR depends on log groups → log groups created first, deleted last.
    // cleanup CR deleted first (runs Lambda that waits for idle + deletes via API),
    // then CFN deletes the log group resources
    stackCleanup.node.addDependency(usersLogGroup);
    stackCleanup.node.addDependency(authLogGroup);
    stackCleanup.node.addDependency(ordersLogGroup);
    stackCleanup.node.addDependency(paymentsLogGroup);
    stackCleanup.node.addDependency(searchLogGroup);
    stackCleanup.node.addDependency(auditLogGroup);
    stackCleanup.node.addDependency(cloudTrailLogGroup);
    stackCleanup.node.addDependency(cleanupLambdaLogGroup);

    // ── Dashboard ──
    createEcommerceDashboard(this, {
      authLambda,
      ordersLambda,
      paymentsLambda,
      usersLambda,
      auditLambda,
      searchLambda,
      authLogGroup,
      ordersLogGroup,
      paymentsLogGroup,
      searchLogGroup,
      phaseExecutionQueue,
      paymentsLatencyAlarm: alarms.paymentsLatencyAlarm,
      gatewayFailureAlarm: alarms.gatewayFailureAlarm,
      paymentsDeclineAlarm: alarms.paymentsDeclineAlarm,
      authLatencySpikeAlarm: alarms.authLatencySpikeAlarm,
      authErrorSpikeAlarm: alarms.authErrorSpikeAlarm,
      authLatencyAnomalyAlarm: alarms.authLatencyAnomalyAlarm,
      ordersInvocationAnomalyAlarm: alarms.ordersInvocationAnomalyAlarm,
      highLatencyCompositeAlarm: alarms.highLatencyCompositeAlarm,
      throughputAlarm: alarms.throughputAlarm,
      slaBreachCompositeAlarm: alarms.slaBreachCompositeAlarm,
    });
  }
}
