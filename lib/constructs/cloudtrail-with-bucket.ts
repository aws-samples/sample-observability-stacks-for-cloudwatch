import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as cloudtrail from 'aws-cdk-lib/aws-cloudtrail';
import { Construct } from 'constructs';
import { IndexedLogGroup, FieldIndexDefinition } from './indexed-log-group.js';

/**
 * Configuration properties for the {@link CloudTrailWithBucket} construct.
 */
export interface CloudTrailWithBucketProps {
  /** The name of the CloudTrail trail. */
  readonly trailName: string;

  /** The name of the S3 bucket that stores CloudTrail log files. */
  readonly bucketName: string;

  /** The name of the CloudWatch Logs log group for CloudTrail events. */
  readonly logGroupName: string;

  /**
   * The number of days log events are retained in the log group.
   *
   * @default logs.RetentionDays.ONE_DAY
   */
  readonly logGroupRetention?: logs.RetentionDays;

  /**
   * Field index definitions for the log group, enabling faster queries on specific fields.
   *
   * @default - No field indexes are created.
   */
  readonly fieldIndexDefinitions?: Record<string, FieldIndexDefinition>;
}

/**
 * A construct that provisions a CloudTrail trail with an associated S3 bucket and CloudWatch Logs log group.
 *
 * The S3 bucket is configured with SSL enforcement, public access blocking, automatic cleanup,
 * and a 1-day lifecycle policy. The trail captures all management events and enables
 * CloudTrail Insights for API call rate and error rate anomaly detection.
 */
export class CloudTrailWithBucket extends Construct {
  public readonly trail: cloudtrail.Trail;
  public readonly bucket: s3.Bucket;
  public readonly logGroup: logs.LogGroup;

  constructor(scope: Construct, id: string, props: CloudTrailWithBucketProps) {
    super(scope, id);

    this.bucket = new s3.Bucket(this, 'Bucket', {
      bucketName: props.bucketName,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      enforceSSL: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      lifecycleRules: [{ expiration: cdk.Duration.days(1) }],
    });

    if (props.fieldIndexDefinitions && Object.keys(props.fieldIndexDefinitions).length > 0) {
      const indexedLogGroup = new IndexedLogGroup(this, 'LogGroup', {
        logGroupName: props.logGroupName,
        retention: props.logGroupRetention ?? logs.RetentionDays.ONE_DAY,
        fieldIndexDefinitions: props.fieldIndexDefinitions,
      });
      this.logGroup = indexedLogGroup.logGroup;
    } else {
      this.logGroup = new logs.LogGroup(this, 'LogGroup', {
        logGroupName: props.logGroupName,
        retention: props.logGroupRetention ?? logs.RetentionDays.ONE_DAY,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      });
    }

    this.trail = new cloudtrail.Trail(this, 'Trail', {
      trailName: props.trailName,
      bucket: this.bucket,
      cloudWatchLogGroup: this.logGroup,
      sendToCloudWatchLogs: true,
      includeGlobalServiceEvents: true,
      isMultiRegionTrail: false,
      managementEvents: cloudtrail.ReadWriteType.ALL,
      insightTypes: [cloudtrail.InsightType.API_CALL_RATE, cloudtrail.InsightType.API_ERROR_RATE],
    });
  }
}
