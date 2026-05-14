import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';

import { Construct } from 'constructs';
import { createAgenticAISavedQueries } from './agenticai/saved-queries.js';
import { createAgenticAIAlarms } from './agenticai/alarms.js';
import { createAgenticAIDashboard } from './agenticai/dashboard-widgets.js';
import { AgentBuildPipeline } from './agenticai/agent-build-pipeline.js';
import { AgentRuntimeConstruct } from './agenticai/agent-runtime.js';
import { AgentCanary } from './agenticai/agent-canary.js';
import { AgentEvaluation } from './agenticai/agent-evaluation.js';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class AgenticAISampleApplication extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Tag all resources in this stack
    cdk.Tags.of(this).add('Project', 'AgenticAI');

    // ── Parameters ──
    const agentName = new cdk.CfnParameter(this, 'AgentName', {
      type: 'String',
      default: 'AwsSupportAgent',
      allowedPattern: '^[a-zA-Z][a-zA-Z0-9_]{0,47}$',
    });

    const imageTag = new cdk.CfnParameter(this, 'ImageTag', {
      type: 'String',
      default: 'latest',
    });

    const networkMode = new cdk.CfnParameter(this, 'NetworkMode', {
      type: 'String',
      default: 'PUBLIC',
      allowedValues: ['PUBLIC', 'PRIVATE'],
    });

    const cfnResponseLayer = new lambda.LayerVersion(this, 'CfnResponseLayer', {
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'app', 'shared')),
      compatibleRuntimes: [lambda.Runtime.PYTHON_3_14],
      description: 'Shared cfnresponse helper for Custom Resource Lambdas',
    });

    // ── Build Pipeline ──
    const buildPipeline = new AgentBuildPipeline(this, 'BuildPipeline', {
      stackName: this.stackName,
      region: this.region,
      account: this.account,
      imageTag,
      cfnResponseLayer,
    });

    // ── Agent Runtime ──
    const runtime = new AgentRuntimeConstruct(this, 'Runtime', {
      ecrRepo: buildPipeline.ecrRepo,
      triggerBuild: buildPipeline.triggerBuild,
      imageTag,
      networkMode,
      agentName,
      stackName: this.stackName,
      region: this.region,
      account: this.account,
    });

    // ── Alarms ──
    const alarms = createAgenticAIAlarms(this, {
      invocationFilterMetric: runtime.invocationFilter.metric(),
      stackName: this.stackName,
      region: this.region,
    });
    const { noInvocationsAlarm, tokenUsageAlarm, highCpuAlarm, highMemoryAlarm } = alarms;

    // ── Synthetic Canary ──
    const canary = new AgentCanary(this, 'Canary', {
      runtimeId: runtime.runtimeId,
      agentRuntime: runtime.agentRuntime,
      stackName: this.stackName,
      region: this.region,
      account: this.account,
    });

    // ── Dashboard ──
    createAgenticAIDashboard(this, {
      runtimeName: runtime.runtimeName,
      spansInvocationFilterMetric: runtime.spansInvocationFilter.metric(),
      noInvocationsAlarm,
      tokenUsageAlarm,
      highCpuAlarm,
      highMemoryAlarm,
      spansLogGroupName: runtime.spansLogGroupName,
      canaryFailedAlarm: canary.canaryFailedAlarm,
      canaryLatencyAlarm: canary.canaryLatencyAlarm,
      canarySuccessMetric: canary.canarySuccessMetric,
      canaryDurationMetric: canary.canaryDurationMetric,
    });

    // ── Saved Queries ──
    createAgenticAISavedQueries(this, {
      spansLogGroupName: runtime.spansLogGroupName,
      agentLogGroupName: runtime.agentLogGroup.logGroupName,
      stackName: this.stackName,
    });

    // ── Stack Cleanup ──
    const cleanupLambdaLogGroup = new logs.LogGroup(this, 'StackCleanupLogs', {
      logGroupName: `/aws/lambda/${this.stackName}-stack-cleanup`,
      retention: logs.RetentionDays.ONE_DAY,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const cleanupFn = new lambda.Function(this, 'StackCleanupFunction', {
      functionName: `${this.stackName}-stack-cleanup`,
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'stack_cleanup.handler',
      timeout: cdk.Duration.minutes(5),
      logGroup: cleanupLambdaLogGroup,
      loggingFormat: lambda.LoggingFormat.JSON,
      systemLogLevelV2: lambda.SystemLogLevel.WARN,
      environment: {
        STACK_NAME: this.stackName,
      },
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'app', 'agenticai')),
      layers: [cfnResponseLayer],
    });
    cleanupFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['logs:DeleteLogGroup', 'logs:DescribeLogGroups'],
        resources: [
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/${this.stackName}-*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/${this.stackName.slice(0, -1)}*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/cwsyn-agenticai-*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/bedrock-agentcore/runtimes/${this.stackName}*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/bedrock-agentcore/evaluations/results/${this.stackName}*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/codebuild/${this.stackName}-*`,
        ],
      }),
    );

    cleanupFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['logs:DescribeLogGroups'],
        resources: ['*'],
      }),
    );

    cleanupFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['synthetics:StopCanary'],
        resources: [`arn:aws:synthetics:${this.region}:${this.account}:canary:agenticai-agent-health`],
      }),
    );

    const stackCleanup = new cdk.CustomResource(this, 'StackCleanup', {
      serviceToken: cleanupFn.functionArn,
      properties: {},
    });

    // Make other resources depend on StackCleanup so that during DELETION
    // (which reverses dependency order) the cleanup runs LAST 
    buildPipeline.triggerBuild.node.addDependency(stackCleanup);
    buildPipeline.sourceBucket.node.addDependency(stackCleanup);
    canary.canary.addDependency(stackCleanup.node.defaultChild as cdk.CfnResource);
    runtime.agentRuntime.addDependency(stackCleanup.node.defaultChild as cdk.CfnResource);
    stackCleanup.node.addDependency(cleanupLambdaLogGroup);

    // ── Evaluations ──
    const evaluation = new AgentEvaluation(this, 'Evaluation', {
      agentRuntime: runtime.agentRuntime,
      runtimeId: runtime.runtimeId,
      runtimeName: runtime.runtimeName,
      stackName: this.stackName,
      region: this.region,
      account: this.account,
    });

    // ── Outputs ──
    new cdk.CfnOutput(this, 'AgentRuntimeId', {
      value: runtime.agentRuntime.getAtt('AgentRuntimeId').toString(),
      exportName: `${this.stackName}-AgentRuntimeId`,
    });

    new cdk.CfnOutput(this, 'ECRRepositoryUri', {
      value: buildPipeline.ecrRepo.repositoryUri,
      exportName: `${this.stackName}-ECRRepositoryUri`,
    });

    new cdk.CfnOutput(this, 'AgentExecutionRoleArn', {
      value: runtime.agentExecutionRole.roleArn,
      exportName: `${this.stackName}-AgentExecutionRoleArn`,
    });

    new cdk.CfnOutput(this, 'DashboardUrl', {
      value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#dashboards:name=AgenticAI-Dashboard`,
    });

    new cdk.CfnOutput(this, 'OnlineEvalConfigId', {
      value: evaluation.onlineEvalConfigId,
    });
  }
}
