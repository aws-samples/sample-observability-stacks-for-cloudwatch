import * as cdk from 'aws-cdk-lib';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Construct } from 'constructs';
import { IndexedLogGroup, FieldIndexDefinition } from './indexed-log-group.js';

/**
 * Configuration properties for the {@link LambdaWithLogGroup} construct.
 */
export interface LambdaWithLogGroupProps {
  /** The name of the Lambda function. */
  readonly functionName: string;

  /** The entry point handler in the format `file.function`. */
  readonly handler: string;

  /** The deployment package containing the Lambda function code. */
  readonly code: lambda.Code;

  /** The name of the CloudWatch Logs log group for the function. */
  readonly logGroupName: string;

  /**
   * The number of days log events are retained before expiring.
   *
   * @default logs.RetentionDays.ONE_DAY
   */
  readonly retention?: logs.RetentionDays;

  /**
   * Field index definitions for the log group, enabling faster queries on specific fields.
   *
   * @default - No field indexes are created.
   */
  readonly fieldIndexDefinitions?: Record<string, FieldIndexDefinition>;

  /**
   * The function execution timeout.
   *
   * @default cdk.Duration.seconds(30)
   */
  readonly timeout?: cdk.Duration;

  /**
   * The amount of memory available to the function at runtime (in MB).
   *
   * @default 256
   */
  readonly memorySize?: number;

  /**
   * Environment variables for the Lambda function.
   *
   * @default - No environment variables.
   */
  readonly environment?: Record<string, string>;

  /**
   * The VPC to place the Lambda function in.
   *
   * @default - Function is not placed in a VPC.
   */
  readonly vpc?: ec2.IVpc;

  /**
   * The subnets within the VPC to place the function in.
   *
   * @default - Default subnets for the VPC.
   */
  readonly vpcSubnets?: ec2.SubnetSelection;

  /**
   * Security groups to associate with the Lambda function.
   *
   * @default - A default security group is created.
   */
  readonly securityGroups?: ec2.ISecurityGroup[];

  /**
   * The Lambda runtime to use.
   *
   * @default lambda.Runtime.PYTHON_3_14
   */
  readonly runtime?: lambda.Runtime;

  /**
   * The maximum number of concurrent executions reserved for this function.
   *
   * @default - No reserved concurrency.
   */
  readonly reservedConcurrentExecutions?: number;
}

/**
 * A construct that creates a Lambda function with a dedicated CloudWatch Logs log group.
 *
 * The log group is created via {@link IndexedLogGroup}, which supports optional field index
 * policies for faster Logs Insights queries. The function and log group share the same lifecycle.
 */
export class LambdaWithLogGroup extends Construct {
  public readonly lambdaFunction: lambda.Function;
  public readonly logGroup: logs.LogGroup;

  constructor(scope: Construct, id: string, props: LambdaWithLogGroupProps) {
    super(scope, id);

    const indexedLogGroup = new IndexedLogGroup(this, 'LogGroup', {
      logGroupName: props.logGroupName,
      retention: props.retention ?? logs.RetentionDays.ONE_DAY,
      fieldIndexDefinitions: props.fieldIndexDefinitions,
    });
    this.logGroup = indexedLogGroup.logGroup;

    this.lambdaFunction = new lambda.Function(this, 'Function', {
      functionName: props.functionName,
      runtime: props.runtime ?? lambda.Runtime.PYTHON_3_14,
      handler: props.handler,
      code: props.code,
      timeout: props.timeout ?? cdk.Duration.seconds(30),
      memorySize: props.memorySize ?? 256,
      logGroup: this.logGroup,
      ...(props.environment ? { environment: props.environment } : {}),
      ...(props.vpc ? { vpc: props.vpc } : {}),
      ...(props.vpcSubnets ? { vpcSubnets: props.vpcSubnets } : {}),
      ...(props.securityGroups ? { securityGroups: props.securityGroups } : {}),
      ...(props.reservedConcurrentExecutions
        ? { reservedConcurrentExecutions: props.reservedConcurrentExecutions }
        : {}),
    });
  }
}
