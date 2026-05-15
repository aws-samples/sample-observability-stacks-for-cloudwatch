import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3_assets from 'aws-cdk-lib/aws-s3-assets';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as synthetics from 'aws-cdk-lib/aws-synthetics';
import { Construct } from 'constructs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AgentCanaryProps {
  readonly runtimeId: string;
  readonly agentRuntime: cdk.CfnResource;
  readonly stackName: string;
  readonly region: string;
  readonly account: string;
}

export class AgentCanary extends Construct {
  public readonly canaryFailedAlarm: cloudwatch.Alarm;
  public readonly canaryLatencyAlarm: cloudwatch.Alarm;
  public readonly canarySuccessMetric: cloudwatch.Metric;
  public readonly canaryDurationMetric: cloudwatch.Metric;
  public readonly canary: synthetics.CfnCanary;

  constructor(scope: Construct, id: string, props: AgentCanaryProps) {
    super(scope, id);

    // ---- Canary Artifacts Bucket ----
    const canaryArtifactsBucket = new s3.Bucket(this, 'CanaryArtifactsBucket', {
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      lifecycleRules: [{ expiration: cdk.Duration.days(30) }],
    });

    // ---- Canary IAM Role ----
    const canaryRole = new iam.Role(this, 'CanaryRole', {
      assumedBy: new iam.ServicePrincipal('lambda.amazonaws.com'),
      description: 'Execution role for AgenticAI Synthetics Canary',
    });

    // Bedrock AgentCore invoke permission (scoped to this runtime)
    canaryRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['bedrock-agentcore:InvokeAgentRuntime'],
        resources: [
          `arn:aws:bedrock-agentcore:${props.region}:${props.account}:runtime/${props.runtimeId}`,
          `arn:aws:bedrock-agentcore:${props.region}:${props.account}:runtime/${props.runtimeId}/*`,
        ],
      }),
    );

    // S3 artifact storage
    canaryRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:PutObject', 's3:GetBucketLocation'],
        resources: [canaryArtifactsBucket.bucketArn, `${canaryArtifactsBucket.bucketArn}/*`],
      }),
    );

    // CloudWatch Logs
    canaryRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [`arn:aws:logs:${props.region}:${props.account}:log-group:/aws/lambda/cwsyn-*`],
      }),
    );

    // CloudWatch Metrics
    canaryRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['cloudwatch:PutMetricData'],
        resources: ['*'],
        conditions: {
          StringEquals: { 'cloudwatch:namespace': 'CloudWatchSynthetics' },
        },
      }),
    );

    // Canary code packaged per Synthetics docs: zip with `python/<filename>.py`
    // for syn-python-selenium runtimes. CDK hashes the asset, so changes to the
    // handler trigger a redeploy, and sibling .py imports work at runtime.
    const canaryCodeAsset = new s3_assets.Asset(this, 'CanaryCodeAsset', {
      path: path.join(__dirname, '..', '..', 'app', 'agenticai', 'canary_handler'),
    });

    canaryRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['s3:GetObject'],
        resources: [canaryCodeAsset.bucket.arnForObjects(canaryCodeAsset.s3ObjectKey)],
      }),
    );

    this.canary = new synthetics.CfnCanary(this, 'AgentHealthCanary', {
      name: 'agenticai-agent-health',
      runtimeVersion: 'syn-python-selenium-10.0',
      artifactS3Location: `s3://${canaryArtifactsBucket.bucketName}/canary-artifacts`,
      executionRoleArn: canaryRole.roleArn,
      schedule: { expression: 'rate(5 minutes)' },
      startCanaryAfterCreation: true,
      provisionedResourceCleanup: 'AUTOMATIC',
      code: {
        handler: 'canary_handler.handler',
        s3Bucket: canaryCodeAsset.s3BucketName,
        s3Key: canaryCodeAsset.s3ObjectKey,
      },
      runConfig: {
        timeoutInSeconds: 60,
        environmentVariables: {
          AGENT_RUNTIME_ARN: `arn:aws:bedrock-agentcore:${props.region}:${props.account}:runtime/${props.runtimeId}`,
          TEST_PROMPT: 'Tell me about Amazon S3',
        },
      },
    });

    // Ensure canary deploys after agent runtime is ready
    this.canary.addDependency(props.agentRuntime);

    // ---- Canary Alarms ----
    this.canarySuccessMetric = new cloudwatch.Metric({
      namespace: 'CloudWatchSynthetics',
      metricName: 'SuccessPercent',
      dimensionsMap: { CanaryName: 'agenticai-agent-health' },
      statistic: 'Average',
      period: cdk.Duration.minutes(5),
    });

    this.canaryDurationMetric = new cloudwatch.Metric({
      namespace: 'CloudWatchSynthetics',
      metricName: 'Duration',
      dimensionsMap: { CanaryName: 'agenticai-agent-health' },
      statistic: 'Average',
      period: cdk.Duration.minutes(5),
    });

    this.canaryFailedAlarm = new cloudwatch.Alarm(this, 'CanaryFailedAlarm', {
      alarmName: `${props.stackName}-canary-failed`,
      alarmDescription: 'AgenticAI synthetic canary failed — agent may be unresponsive',
      metric: this.canarySuccessMetric,
      threshold: 100,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    });

    this.canaryLatencyAlarm = new cloudwatch.Alarm(this, 'CanaryLatencyAlarm', {
      alarmName: `${props.stackName}-canary-high-latency`,
      alarmDescription: 'AgenticAI canary latency exceeds 30s — agent may be degraded',
      metric: this.canaryDurationMetric,
      threshold: 30000,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
  }
}
