import * as cdk from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface AgentRuntimeProps {
  ecrRepo: ecr.Repository;
  triggerBuild: cdk.CustomResource;
  imageTag: cdk.CfnParameter;
  networkMode: cdk.CfnParameter;
  agentName: cdk.CfnParameter;
  stackName: string;
  region: string;
  account: string;
}

export class AgentRuntimeConstruct extends Construct {
  public readonly agentRuntime: cdk.CfnResource;
  public readonly runtimeId: string;
  public readonly runtimeName: string;
  public readonly agentExecutionRole: iam.Role;
  public readonly agentLogGroup: logs.ILogGroup;
  public readonly spansLogGroupName: string;
  public readonly invocationFilter: logs.MetricFilter;
  public readonly spansInvocationFilter: logs.MetricFilter;

  constructor(scope: Construct, id: string, props: AgentRuntimeProps) {
    super(scope, id);

    // ── Agent Execution Role ──
    this.agentExecutionRole = new iam.Role(this, 'AgentExecutionRole', {
      roleName: `${props.stackName}-agent-execution-role`,
      assumedBy: new iam.ServicePrincipal('bedrock-agentcore.amazonaws.com', {
        conditions: {
          StringEquals: { 'aws:SourceAccount': props.account },
          ArnLike: {
            'aws:SourceArn': `arn:aws:bedrock-agentcore:${props.region}:${props.account}:*`,
          },
        },
      }),
    });

    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'ECRImageAccess',
        actions: ['ecr:BatchGetImage', 'ecr:GetDownloadUrlForLayer', 'ecr:BatchCheckLayerAvailability'],
        resources: [props.ecrRepo.repositoryArn],
      }),
    );

    // ecr:GetAuthorizationToken does not support resource-level permissions;
    // '*' is the only valid resource value.
    // https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazonelasticcontainerregistry.html
    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'ECRTokenAccess',
        actions: ['ecr:GetAuthorizationToken'],
        resources: ['*'],
      }),
    );

    const stackNameUnderscore = props.stackName.replace(/-/g, '_');
    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchLogsDescribe',
        actions: ['logs:DescribeLogGroups'],
        resources: [
          `arn:aws:logs:${props.region}:${props.account}:log-group:/aws/bedrock-agentcore/runtimes/${stackNameUnderscore}_${props.agentName.valueAsString}-*`,
        ],
      }),
    );

    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchLogsGroupAccess',
        actions: ['logs:DescribeLogStreams', 'logs:CreateLogGroup'],
        resources: [
          `arn:aws:logs:${props.region}:${props.account}:log-group:/aws/bedrock-agentcore/runtimes/${stackNameUnderscore}_${props.agentName.valueAsString}-*`,
        ],
      }),
    );

    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchLogsStreamAccess',
        actions: ['logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [
          `arn:aws:logs:${props.region}:${props.account}:log-group:/aws/bedrock-agentcore/runtimes/${stackNameUnderscore}_${props.agentName.valueAsString}-*:log-stream:*`,
        ],
      }),
    );

    // X-Ray tracing actions do not support resource-level permissions; '*' is
    // the only valid resource value per AWS service-authorization docs:
    // https://docs.aws.amazon.com/service-authorization/latest/reference/list_awsx-ray.html
    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'XRayTracing',
        actions: [
          'xray:PutTraceSegments',
          'xray:PutTelemetryRecords',
          'xray:GetSamplingRules',
          'xray:GetSamplingTargets',
        ],
        resources: ['*'],
      }),
    );

    // cloudwatch:PutMetricData does not support resource-level permissions;
    // '*' is the only valid resource value. The namespace condition restricts
    // writes to the bedrock-agentcore namespace.
    // https://docs.aws.amazon.com/service-authorization/latest/reference/list_amazoncloudwatch.html
    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchMetrics',
        actions: ['cloudwatch:PutMetricData'],
        resources: ['*'],
        conditions: {
          StringEquals: { 'cloudwatch:namespace': 'bedrock-agentcore' },
        },
      }),
    );

    this.agentExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'BedrockModelInvocation',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:aws:bedrock:*::foundation-model/amazon.nova-2-lite-v1:0`,
          `arn:aws:bedrock:${props.region}:${props.account}:inference-profile/us.amazon.nova-2-lite-v1:0`,
        ],
      }),
    );

    // ── AgentCore Runtime ──

    this.agentRuntime = new cdk.CfnResource(this, 'AgentRuntime', {
      type: 'AWS::BedrockAgentCore::Runtime',
      properties: {
        AgentRuntimeName: `${stackNameUnderscore}_${props.agentName.valueAsString}`,
        AgentRuntimeArtifact: {
          ContainerConfiguration: {
            ContainerUri: `${props.ecrRepo.repositoryUri}:${props.imageTag.valueAsString}`,
          },
        },
        RoleArn: this.agentExecutionRole.roleArn,
        NetworkConfiguration: {
          NetworkMode: props.networkMode.valueAsString,
        },
        Description: `AWS Support Agent runtime for ${props.stackName}`,
      },
    });

    this.agentRuntime.addDependency(props.triggerBuild.node.defaultChild as cdk.CfnResource);

    // ── Observability ──
    this.runtimeName = `${stackNameUnderscore}_${props.agentName.valueAsString}`;
    this.runtimeId = this.agentRuntime.getAtt('AgentRuntimeId').toString();

    this.agentLogGroup = logs.LogGroup.fromLogGroupName(
      this,
      'AgentLogGroup',
      cdk.Fn.sub('/aws/bedrock-agentcore/runtimes/${RuntimeId}-DEFAULT', { RuntimeId: this.runtimeId }),
    );

    // --- Metric Filters ---
    new logs.MetricFilter(this, 'ErrorMetricFilter', {
      logGroup: this.agentLogGroup,
      filterPattern: logs.FilterPattern.anyTerm('ERROR', 'error', 'Exception', 'Traceback'),
      metricNamespace: `${props.stackName}/Agent`,
      metricName: 'ErrorCount',
      metricValue: '1',
      defaultValue: 0,
    });

    this.invocationFilter = new logs.MetricFilter(this, 'InvocationMetricFilter', {
      logGroup: this.agentLogGroup,
      filterPattern: logs.FilterPattern.literal('Invocation completed successfully'),
      metricNamespace: `${props.stackName}/Agent`,
      metricName: 'InvocationCount',
      metricValue: '1',
      defaultValue: 0,
    });

    // `aws/spans` is the account-level system log group that AgentCore
    // Transaction Search writes to. Must be enabled before deploying this
    // stack (CLI auto-enables; standalone deploys: see README prerequisites).
    const spansLogGroup = logs.LogGroup.fromLogGroupName(this, 'SpansLogGroup', 'aws/spans');

    new logs.MetricFilter(this, 'ToolUseMetricFilter', {
      logGroup: spansLogGroup,
      filterPattern: logs.FilterPattern.literal(`"execute_tool" "${this.runtimeName}"`),
      metricNamespace: `${props.stackName}/Agent`,
      metricName: 'ToolUseCount',
      metricValue: '1',
      defaultValue: 0,
    });

    this.spansInvocationFilter = new logs.MetricFilter(this, 'SpansInvocationMetricFilter', {
      logGroup: spansLogGroup,
      filterPattern: logs.FilterPattern.literal(`"POST /invocations" "${this.runtimeName}"`),
      metricNamespace: `${props.stackName}/Agent`,
      metricName: 'SpansInvocationCount',
      metricValue: '1',
      defaultValue: 0,
    });

    this.spansLogGroupName = 'aws/spans';
  }
}
