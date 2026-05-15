import * as cdk from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as codebuild from 'aws-cdk-lib/aws-codebuild';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AgentBuildPipelineProps {
  readonly stackName: string;
  readonly region: string;
  readonly account: string;
  readonly imageTag: cdk.CfnParameter;
  readonly cfnResponseLayer: lambda.LayerVersion;
}

export class AgentBuildPipeline extends Construct {
  public readonly ecrRepo: ecr.Repository;
  public readonly triggerBuild: cdk.CustomResource;
  public readonly sourceBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: AgentBuildPipelineProps) {
    super(scope, id);

    // ── S3 Bucket - Agent Source ──
    this.sourceBucket = new s3.Bucket(this, 'AgentSourceBucket', {
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      versioned: false,
    });

    // Upload app/agenticai/ directory to S3
    const sourceDeployment = new s3deploy.BucketDeployment(this, 'DeployAgentSource', {
      sources: [s3deploy.Source.asset(path.join(__dirname, '..', '..', 'app', 'agenticai', 'agent'))],
      destinationBucket: this.sourceBucket,
      destinationKeyPrefix: 'agent-source',
      logGroup: new logs.LogGroup(this, 'DeployAgentSourceLogs', {
        logGroupName: `/aws/lambda/${props.stackName}-deploy-agent-source`,
        retention: logs.RetentionDays.ONE_DAY,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    });

    // ── ECR Repository ──
    this.ecrRepo = new ecr.Repository(this, 'ECRRepository', {
      imageScanOnPush: true,
      imageTagMutability: ecr.TagMutability.MUTABLE,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      emptyOnDelete: true,
    });

    this.ecrRepo.addToResourcePolicy(
      new iam.PolicyStatement({
        sid: 'AllowPullFromAccount',
        effect: iam.Effect.ALLOW,
        principals: [new iam.AccountRootPrincipal()],
        actions: ['ecr:BatchGetImage', 'ecr:GetDownloadUrlForLayer'],
      }),
    );

    // ── CodeBuild Role ──
    const codeBuildRole = new iam.Role(this, 'CodeBuildRole', {
      roleName: `${props.stackName}-codebuild-role`,
      assumedBy: new iam.ServicePrincipal('codebuild.amazonaws.com'),
    });

    codeBuildRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchLogs',
        actions: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [`arn:aws:logs:${props.region}:${props.account}:log-group:/aws/codebuild/*`],
      }),
    );

    codeBuildRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'ECRAuthToken',
        actions: ['ecr:GetAuthorizationToken'],
        resources: ['*'],
      }),
    );

    codeBuildRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'ECRRepoAccess',
        actions: [
          'ecr:BatchCheckLayerAvailability',
          'ecr:GetDownloadUrlForLayer',
          'ecr:BatchGetImage',
          'ecr:PutImage',
          'ecr:InitiateLayerUpload',
          'ecr:UploadLayerPart',
          'ecr:CompleteLayerUpload',
        ],
        resources: [this.ecrRepo.repositoryArn],
      }),
    );

    // Grant CodeBuild read access to the source bucket
    this.sourceBucket.grantRead(codeBuildRole);

    // ── CodeBuild Project ──
    const codeBuildLogGroup = new logs.LogGroup(this, 'CodeBuildLogGroup', {
      logGroupName: `/aws/codebuild/${props.stackName}-aws-support-agent-build`,
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const buildProject = new codebuild.Project(this, 'AgentImageBuildProject', {
      projectName: `${props.stackName}-aws-support-agent-build`,
      description: `Build AWS Support Agent Docker image for ${props.stackName}`,
      role: codeBuildRole,
      logging: {
        cloudWatch: {
          logGroup: codeBuildLogGroup,
        },
      },
      environment: {
        buildImage: codebuild.LinuxArmBuildImage.AMAZON_LINUX_2_STANDARD_3_0,
        computeType: codebuild.ComputeType.SMALL,
        privileged: true,
        environmentVariables: {
          AWS_DEFAULT_REGION: { value: props.region },
          AWS_ACCOUNT_ID: { value: props.account },
          IMAGE_REPO_NAME: { value: this.ecrRepo.repositoryName },
          IMAGE_TAG: { value: props.imageTag.valueAsString },
        },
      },
      source: codebuild.Source.s3({
        bucket: this.sourceBucket,
        path: 'agent-source/',
      }),
      buildSpec: codebuild.BuildSpec.fromObject({
        version: '0.2',
        phases: {
          pre_build: {
            commands: [
              'echo Logging in to Amazon ECR...',
              'aws ecr get-login-password --region $AWS_DEFAULT_REGION | docker login --username AWS --password-stdin $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com',
            ],
          },
          build: {
            commands: [
              'echo Build started on `date`',
              'echo Building ARM64 image from source...',
              'docker build -t $IMAGE_REPO_NAME:$IMAGE_TAG .',
              'docker tag $IMAGE_REPO_NAME:$IMAGE_TAG $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$IMAGE_REPO_NAME:$IMAGE_TAG',
            ],
          },
          post_build: {
            commands: [
              'echo Pushing the Docker image...',
              'docker push $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$IMAGE_REPO_NAME:$IMAGE_TAG',
              'echo ARM64 Docker image pushed successfully',
            ],
          },
        },
      }),
    });

    // Remove artifacts (CDK adds them by default with S3 source)
    const cfnBuildProject = buildProject.node.defaultChild as codebuild.CfnProject;
    cfnBuildProject.addPropertyOverride('Artifacts', { Type: 'NO_ARTIFACTS' });

    // ── Lambda - CodeBuild Trigger ──
    const triggerFn = new lambda.Function(this, 'CodeBuildTriggerFunction', {
      functionName: `${props.stackName}-codebuild-trigger`,
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'codebuild_trigger.handler',
      timeout: cdk.Duration.minutes(15),
      logGroup: new logs.LogGroup(this, 'CodeBuildTriggerLogs', {
        logGroupName: `/aws/lambda/${props.stackName}-codebuild-trigger`,
        retention: logs.RetentionDays.ONE_DAY,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
      code: lambda.Code.fromAsset(
        path.join(__dirname, '..', '..', 'app', 'agenticai', 'codebuild'),
      ),
      layers: [props.cfnResponseLayer],
    });

    triggerFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['codebuild:StartBuild', 'codebuild:BatchGetBuilds', 'codebuild:BatchGetProjects'],
        resources: [buildProject.projectArn],
      }),
    );

    // ── Custom Resource - Trigger Build ──
    this.triggerBuild = new cdk.CustomResource(this, 'TriggerImageBuild', {
      serviceToken: triggerFn.functionArn,
      properties: {
        ProjectName: buildProject.projectName,
        WaitForCompletion: 'true',
      },
    });

    this.triggerBuild.node.addDependency(this.ecrRepo);
    this.triggerBuild.node.addDependency(buildProject);
    this.triggerBuild.node.addDependency(sourceDeployment);
  }
}
