import * as cdk from 'aws-cdk-lib';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import { Construct } from 'constructs';

/**
 * Configuration properties for the {@link FifoQueueWithDlq} construct.
 */
export interface FifoQueueWithDlqProps {
  /** The prefix used to name the FIFO queue and its dead-letter queue. */
  readonly queueNamePrefix: string;

  /**
   * The length of time a message is hidden after being received, before it becomes visible again.
   *
   * @default - SQS default (30 seconds).
   */
  readonly visibilityTimeout?: cdk.Duration;

  /**
   * The time duration for which messages are retained in the queue before being discarded.
   *
   * @default cdk.Duration.minutes(60)
   */
  readonly retentionPeriod?: cdk.Duration;

  /**
   * The number of times a message can be received before being sent to the dead-letter queue.
   *
   * @default 3
   */
  readonly maxReceiveCount?: number;
}

/**
 * A construct that creates a FIFO SQS queue paired with a dead-letter queue.
 *
 * The primary queue uses content-based deduplication. Messages that exceed
 * the maximum receive count are moved to the dead-letter queue (DLQ), which retains
 * messages for 60 seconds. No redrive is configured — the DLQ exists solely to
 * unblock the main queue when a message fails processing after 3 attempts.
 */
export class FifoQueueWithDlq extends Construct {
  public readonly queue: sqs.Queue;
  public readonly deadLetterQueue: sqs.Queue;

  constructor(scope: Construct, id: string, props: FifoQueueWithDlqProps) {
    super(scope, id);

    this.deadLetterQueue = new sqs.Queue(this, 'DLQ', {
      queueName: `${props.queueNamePrefix}-dlq.fifo`,
      fifo: true,
      retentionPeriod: cdk.Duration.seconds(60),
      enforceSSL: true,
    });

    this.queue = new sqs.Queue(this, 'Queue', {
      queueName: `${props.queueNamePrefix}.fifo`,
      fifo: true,
      contentBasedDeduplication: true,
      visibilityTimeout: props.visibilityTimeout,
      retentionPeriod: props.retentionPeriod ?? cdk.Duration.minutes(60),
      enforceSSL: true,
      deadLetterQueue: {
        queue: this.deadLetterQueue,
        maxReceiveCount: props.maxReceiveCount ?? 3,
      },
    });
  }
}
