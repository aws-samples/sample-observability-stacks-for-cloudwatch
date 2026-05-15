import * as cdk from 'aws-cdk-lib';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface AgentEvaluationProps {
  readonly agentRuntime: cdk.CfnResource;
  readonly runtimeId: string;
  readonly runtimeName: string;
  readonly stackName: string;
  readonly region: string;
  readonly account: string;
}

/**
 * Creates online evaluation resources for a Bedrock AgentCore runtime,
 * including the execution role, IAM policies, and OnlineEvaluationConfig.
 */
export class AgentEvaluation extends Construct {
  public readonly onlineEvalConfigId: string;

  constructor(scope: Construct, id: string, props: AgentEvaluationProps) {
    super(scope, id);

    // IAM role for online evaluation execution
    const evalExecutionRole = new iam.Role(this, 'EvalExecutionRole', {
      roleName: `${props.stackName}-eval-execution-role`,
      assumedBy: new iam.ServicePrincipal('bedrock-agentcore.amazonaws.com', {
        conditions: {
          StringEquals: { 'aws:SourceAccount': props.account },
        },
      }),
    });

    const stackNameUnderscore = props.stackName.replace(/-/g, '_');

    evalExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchLogReadStatement',
        actions: ['logs:DescribeLogGroups', 'logs:GetQueryResults', 'logs:StartQuery'],
        resources: ['*'],
      }),
    );

    evalExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchLogWriteStatement',
        actions: ['logs:CreateLogGroup', 'logs:CreateLogStream', 'logs:PutLogEvents'],
        resources: [`arn:aws:logs:${props.region}:${props.account}:log-group:/aws/bedrock-agentcore/evaluations/*`],
      }),
    );

    evalExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'CloudWatchIndexPolicyStatement',
        actions: ['logs:DescribeIndexPolicies', 'logs:PutIndexPolicy'],
        resources: [
          `arn:aws:logs:${props.region}:${props.account}:log-group:aws/spans`,
          `arn:aws:logs:${props.region}:${props.account}:log-group:aws/spans:*`,
        ],
      }),
    );

    evalExecutionRole.addToPolicy(
      new iam.PolicyStatement({
        sid: 'BedrockInvokeStatement',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:aws:bedrock:${props.region}::foundation-model/*`,
          `arn:aws:bedrock:${props.region}:${props.account}:inference-profile/*`,
        ],
      }),
    );

    // Online evaluation config — continuous monitoring with builtin evaluators
    const onlineEvalConfig = new cdk.CfnResource(this, 'OnlineEvaluationConfig', {
      type: 'AWS::BedrockAgentCore::OnlineEvaluationConfig',
      properties: {
        OnlineEvaluationConfigName: `${stackNameUnderscore}_online_eval`,
        Description: `Continuous evaluation for ${props.runtimeName} agent`,
        EvaluationExecutionRoleArn: evalExecutionRole.roleArn,
        DataSourceConfig: {
          CloudWatchLogs: {
            LogGroupNames: [
              cdk.Fn.sub('/aws/bedrock-agentcore/runtimes/${RuntimeId}-DEFAULT', { RuntimeId: props.runtimeId }),
            ],
            ServiceNames: [`${props.runtimeName}.DEFAULT`],
          },
        },
        Evaluators: [
          { EvaluatorId: 'Builtin.Helpfulness' },
          { EvaluatorId: 'Builtin.Correctness' },
          { EvaluatorId: 'Builtin.GoalSuccessRate' },
        ],
        Rule: {
          SamplingConfig: {
            SamplingPercentage: 55,
          },
          SessionConfig: {
            SessionTimeoutMinutes: 1,
          },
        },
      },
    });

    onlineEvalConfig.addDependency(props.agentRuntime);

    this.onlineEvalConfigId = onlineEvalConfig.getAtt('OnlineEvaluationConfigId').toString();
  }
}
