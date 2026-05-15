import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as devopsagent from 'aws-cdk-lib/aws-devopsagent';
import { Construct } from 'constructs';

export interface DevOpsAgentProps {
  readonly securityCode: lambda.Code;
  readonly cfnResponseLayer: lambda.LayerVersion;
}

export interface DevOpsAgentResources {
  readonly agentSpace: devopsagent.CfnAgentSpace;
  readonly association: devopsagent.CfnAssociation;
  readonly webhookForwarderLambda: lambda.Function;
}

export function createSecurityOpsDevOpsAgentResources(scope: Construct, props: DevOpsAgentProps): DevOpsAgentResources {
  const stack = cdk.Stack.of(scope);

  // ── Agent Space IAM Role ──
  // Assumed by the DevOps Agent service to monitor this account.
  // Trust policy scoped to this account + agent space ARN.
  const agentSpaceRole = new iam.Role(scope, 'DevOpsAgentSpaceRole', {
    roleName: 'DevOpsAgentRole-AgentSpace-SecurityOps',
    assumedBy: new iam.ServicePrincipal('aidevops.amazonaws.com', {
      conditions: {
        StringEquals: {
          'aws:SourceAccount': stack.account,
        },
        ArnLike: {
          'aws:SourceArn': `arn:aws:aidevops:${stack.region}:${stack.account}:agentspace/*`,
        },
      },
    }),
  });

  // CloudWatch Logs — scoped to /securityops/* log groups
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'CloudWatchLogsSecurityOps',
      actions: [
        'logs:GetLogEvents',
        'logs:FilterLogEvents',
        'logs:DescribeLogGroups',
        'logs:DescribeLogStreams',
        'logs:GetLogRecord',
        'logs:GetQueryResults',
        'logs:StartQuery',
        'logs:StopQuery',
      ],
      resources: [
        `arn:aws:logs:${stack.region}:${stack.account}:log-group:/securityops/*`,
        `arn:aws:logs:${stack.region}:${stack.account}:log-group:/aws/lambda/securityops-*`,
      ],
    }),
  );

  // CloudWatch Metrics & Alarms — scoped to SecurityOps-* alarms,
  // but metrics read requires * resource (API limitation). Region-restricted.
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'CloudWatchMetrics',
      actions: [
        'cloudwatch:GetMetricData',
        'cloudwatch:GetMetricStatistics',
        'cloudwatch:ListMetrics',
        'cloudwatch:DescribeAlarmsForMetric',
      ],
      resources: ['*'],
      conditions: {
        StringEquals: {
          'aws:RequestedRegion': stack.region,
        },
      },
    }),
  );
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'CloudWatchAlarmsSecurityOps',
      actions: ['cloudwatch:DescribeAlarms', 'cloudwatch:DescribeAlarmHistory'],
      resources: [`arn:aws:cloudwatch:${stack.region}:${stack.account}:alarm:SecurityOps-*`],
    }),
  );

  // Lambda — scoped to securityops-* functions (read-only)
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'LambdaSecurityOps',
      actions: ['lambda:GetFunction', 'lambda:GetFunctionConfiguration'],
      resources: [`arn:aws:lambda:${stack.region}:${stack.account}:function:securityops-*`],
    }),
  );

  // SQS — scoped to securityops-* queues (read-only)
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'SqsSecurityOps',
      actions: ['sqs:GetQueueAttributes', 'sqs:GetQueueUrl'],
      resources: [`arn:aws:sqs:${stack.region}:${stack.account}:securityops-*`],
    }),
  );

  // CloudTrail — read-only for the securityops trail
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'CloudTrailSecurityOpsTrail',
      actions: ['cloudtrail:GetTrailStatus', 'cloudtrail:DescribeTrails'],
      resources: [`arn:aws:cloudtrail:${stack.region}:${stack.account}:trail/securityops-trail-*`],
    }),
  );
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'CloudTrailLookupEvents',
      actions: ['cloudtrail:LookupEvents'],
      resources: ['*'],
      conditions: {
        StringEquals: {
          'aws:RequestedRegion': stack.region,
        },
      },
    }),
  );

  // VPC Flow Logs — read-only for the securityops VPC flow log group
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'VpcFlowLogsSecurityOps',
      actions: [
        'ec2:DescribeFlowLogs',
        'ec2:DescribeVpcs',
        'ec2:DescribeSubnets',
        'ec2:DescribeSecurityGroups',
        'ec2:DescribeInstances',
        'ec2:DescribeNetworkInterfaces',
      ],
      resources: ['*'],
      conditions: {
        StringEquals: {
          'aws:RequestedRegion': stack.region,
        },
      },
    }),
  );

  // CloudWatch Dashboard — scoped to the securityops dashboard
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'CloudWatchDashboardSecurityOps',
      actions: ['cloudwatch:GetDashboard'],
      resources: [`arn:aws:cloudwatch::${stack.account}:dashboard/SecurityOps-*`],
    }),
  );
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'CloudWatchListDashboards',
      actions: ['cloudwatch:ListDashboards'],
      resources: ['*'],
    }),
  );

  // Resource Explorer — allow service-linked role creation for topology discovery
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'AllowCreateServiceLinkedRoles',
      actions: ['iam:CreateServiceLinkedRole'],
      resources: [
        `arn:aws:iam::${stack.account}:role/aws-service-role/resource-explorer-2.amazonaws.com/AWSServiceRoleForResourceExplorer`,
      ],
    }),
  );

  // Resource Explorer — read-only for topology building
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'ResourceExplorer',
      actions: ['resource-explorer-2:Search', 'resource-explorer-2:GetView', 'resource-explorer-2:ListViews'],
      resources: ['*'],
    }),
  );

  // Tag read access — needed for the agent to discover resource relationships
  agentSpaceRole.addToPolicy(
    new iam.PolicyStatement({
      sid: 'TagReadAccess',
      actions: ['tag:GetResources', 'tag:GetTagKeys', 'tag:GetTagValues'],
      resources: ['*'],
    }),
  );

  // ── Operator App IAM Role ──
  const operatorAppRole = new iam.Role(scope, 'DevOpsOperatorAppRole', {
    roleName: 'DevOpsAgentRole-WebappAdmin-SecurityOps',
    assumedBy: new iam.ServicePrincipal('aidevops.amazonaws.com', {
      conditions: {
        StringEquals: {
          'aws:SourceAccount': stack.account,
        },
        ArnLike: {
          'aws:SourceArn': `arn:aws:aidevops:${stack.region}:${stack.account}:agentspace/*`,
        },
      },
    }),
    managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AIDevOpsOperatorAppAccessPolicy')],
  });
  operatorAppRole.assumeRolePolicy?.addStatements(
    new iam.PolicyStatement({
      effect: iam.Effect.ALLOW,
      principals: [new iam.ServicePrincipal('aidevops.amazonaws.com')],
      actions: ['sts:TagSession'],
      conditions: {
        StringEquals: {
          'aws:SourceAccount': stack.account,
        },
        ArnLike: {
          'aws:SourceArn': `arn:aws:aidevops:${stack.region}:${stack.account}:agentspace/*`,
        },
      },
    }),
  );

  // ── CfnAgentSpace ──
  const agentSpace = new devopsagent.CfnAgentSpace(scope, 'DevOpsAgentSpace', {
    name: 'SecurityOps-AgentSpace',
    description: 'Agent space for the SecurityOps sample application — automated security incident investigation',
    operatorApp: {
      iam: {
        operatorAppRoleArn: operatorAppRole.roleArn,
      },
    },
  });
  agentSpace.applyRemovalPolicy(cdk.RemovalPolicy.DESTROY);
  agentSpace.node.addDependency(agentSpaceRole);
  agentSpace.node.addDependency(operatorAppRole);

  // ── CfnAssociation (monitor — single account) ──
  const monitorAssociation = new devopsagent.CfnAssociation(scope, 'DevOpsAgentAssociation', {
    agentSpaceId: agentSpace.attrAgentSpaceId,
    serviceId: 'aws',
    configuration: {
      aws: {
        assumableRoleArn: agentSpaceRole.roleArn,
        accountId: stack.account,
        accountType: 'monitor',
      },
    },
  });
  monitorAssociation.applyRemovalPolicy(cdk.RemovalPolicy.DESTROY);

  // ── Secrets Manager Secret for webhook credentials ──
  const webhookSecret = new secretsmanager.Secret(scope, 'DevOpsAgentWebhookSecret', {
    secretName: 'securityops-devops-agent-webhook',
    description: 'Webhook URL and HMAC secret for SecurityOps DevOps Agent integration',
    removalPolicy: cdk.RemovalPolicy.DESTROY,
  });

  // ── Webhook Setup Custom Resource ──
  const webhookSetupLogGroup = new logs.LogGroup(scope, 'WebhookSetupLogGroup', {
    logGroupName: '/aws/lambda/securityops-devops-agent-webhook-setup',
    retention: logs.RetentionDays.ONE_DAY,
    removalPolicy: cdk.RemovalPolicy.DESTROY,
  });

  const webhookSetupLambda = new lambda.Function(scope, 'DevOpsAgentWebhookSetupLambda', {
    functionName: 'securityops-devops-agent-webhook-setup',
    runtime: lambda.Runtime.PYTHON_3_14,
    handler: 'devops_agent_webhook_setup.handler',
    code: props.securityCode,
    timeout: cdk.Duration.minutes(2),
    logGroup: webhookSetupLogGroup,
    layers: [props.cfnResponseLayer],
  });

  webhookSetupLambda.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['secretsmanager:PutSecretValue', 'secretsmanager:GetSecretValue'],
      resources: [webhookSecret.secretArn],
    }),
  );
  webhookSetupLambda.addToRolePolicy(
    new iam.PolicyStatement({
      sid: 'DevOpsAgentAccountLevel',
      actions: ['aidevops:RegisterService', 'aidevops:DeregisterService', 'aidevops:ListServices'],
      resources: ['*'],
      conditions: {
        StringEquals: {
          'aws:RequestedRegion': stack.region,
        },
      },
    }),
  );
  webhookSetupLambda.addToRolePolicy(
    new iam.PolicyStatement({
      sid: 'DevOpsAgentSpaceLevel',
      actions: ['aidevops:AssociateService', 'aidevops:DisassociateService'],
      resources: [`arn:aws:aidevops:${stack.region}:${stack.account}:agentspace/*`],
    }),
  );

  const webhookSetup = new cdk.CustomResource(scope, 'DevOpsAgentWebhookSetup', {
    serviceToken: webhookSetupLambda.functionArn,
    properties: {
      AgentSpaceId: agentSpace.attrAgentSpaceId,
      SecretArn: webhookSecret.secretArn,
    },
  });
  webhookSetup.node.addDependency(agentSpace);
  webhookSetup.node.addDependency(monitorAssociation);

  // ── Webhook Forwarder Lambda ──
  const webhookForwarderLogGroup = new logs.LogGroup(scope, 'WebhookForwarderLogGroup', {
    logGroupName: '/aws/lambda/securityops-devops-agent-webhook',
    retention: logs.RetentionDays.ONE_WEEK,
    removalPolicy: cdk.RemovalPolicy.DESTROY,
  });

  const webhookForwarderLambda = new lambda.Function(scope, 'DevOpsAgentWebhookForwarderLambda', {
    functionName: 'securityops-devops-agent-webhook',
    runtime: lambda.Runtime.PYTHON_3_14,
    handler: 'devops_agent_webhook.handler',
    code: props.securityCode,
    timeout: cdk.Duration.seconds(30),
    logGroup: webhookForwarderLogGroup,
    environment: {
      WEBHOOK_SECRET_ARN: webhookSecret.secretArn,
    },
  });

  webhookForwarderLambda.addToRolePolicy(
    new iam.PolicyStatement({
      actions: ['secretsmanager:GetSecretValue'],
      resources: [webhookSecret.secretArn],
    }),
  );

  webhookForwarderLambda.node.addDependency(webhookSetup);

  // ── EventBridge Rule ──
  // Matches SecurityOps-* alarms transitioning to ALARM state.
  const alarmEventRule = new events.Rule(scope, 'AlarmToDevOpsAgentRule', {
    ruleName: 'SecurityOps-AlarmToDevOpsAgent',
    description: 'Routes SecurityOps alarm state changes to DevOps Agent webhook forwarder',
    eventPattern: {
      source: ['aws.cloudwatch'],
      detailType: ['CloudWatch Alarm State Change'],
      detail: {
        alarmName: [{ prefix: 'SecurityOps-' }],
        state: {
          value: ['ALARM'],
        },
      },
    },
  });
  alarmEventRule.addTarget(new targets.LambdaFunction(webhookForwarderLambda));

  // ── Outputs ──
  new cdk.CfnOutput(scope, 'DevOpsAgentSpaceId', {
    value: agentSpace.attrAgentSpaceId,
    description: 'DevOps Agent Space ID',
  });

  new cdk.CfnOutput(scope, 'DevOpsAgentConsoleUrl', {
    value: `https://${stack.region}.console.aws.amazon.com/devops-agent/home?region=${stack.region}`,
    description: 'DevOps Agent Console URL',
  });

  return {
    agentSpace,
    association: monitorAssociation,
    webhookForwarderLambda,
  };
}
