import * as cdk from 'aws-cdk-lib';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

/**
 * Defines the type of a field index on a CloudWatch Logs log group.
 *
 * - `FACET` — Optimized for high-cardinality filtering and grouping.
 * - `FIELD_INDEX` — Optimized for exact-match lookups on specific field values.
 */
export interface FieldIndexDefinition {
  /** The index type: `FACET` for high-cardinality fields, `FIELD_INDEX` for exact-match lookups. */
  readonly type: 'FACET' | 'FIELD_INDEX';
}

/**
 * Configuration properties for the {@link IndexedLogGroup} construct.
 */
export interface IndexedLogGroupProps {
  /** The name of the CloudWatch Logs log group. */
  readonly logGroupName: string;

  /**
   * The number of days log events are retained before expiring.
   *
   * @default logs.RetentionDays.ONE_DAY
   */
  readonly retention?: logs.RetentionDays;

  /**
   * Field index definitions to apply to the log group for faster queries.
   *
   * @default - No field indexes are created.
   */
  readonly fieldIndexDefinitions?: Record<string, FieldIndexDefinition>;

  /**
   * The log group class (Standard or Infrequent Access).
   *
   * @default logs.LogGroupClass.STANDARD
   */
  readonly logGroupClass?: logs.LogGroupClass;
}

/**
 * A construct that creates a CloudWatch Logs log group with optional field index policies.
 *
 * Field indexes enable faster CloudWatch Logs Insights queries by allowing the service
 * to skip scanning irrelevant log events. The construct uses a CloudFormation property
 * override to configure `FieldIndexPolicies`, which is not yet exposed by the L2 construct.
 */
export class IndexedLogGroup extends Construct {
  public readonly logGroup: logs.LogGroup;

  constructor(scope: Construct, id: string, props: IndexedLogGroupProps) {
    super(scope, id);

    this.logGroup = new logs.LogGroup(this, 'LogGroup', {
      logGroupName: props.logGroupName,
      retention: props.retention ?? logs.RetentionDays.ONE_DAY,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      ...(props.logGroupClass ? { logGroupClass: props.logGroupClass } : {}),
    });

    if (props.fieldIndexDefinitions && Object.keys(props.fieldIndexDefinitions).length > 0) {
      const cfnLogGroup = this.logGroup.node.defaultChild as logs.CfnLogGroup;
      const fieldsV2: Record<string, { type: string }> = {};
      for (const [fieldName, def] of Object.entries(props.fieldIndexDefinitions)) {
        fieldsV2[fieldName] = { type: def.type };
      }
      cfnLogGroup.addPropertyOverride('FieldIndexPolicies', [{ FieldsV2: fieldsV2 }]);
    }
  }
}
