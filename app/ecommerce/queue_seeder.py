import json
from typing import Any

import boto3
import cfnresponse

sqs = boto3.client("sqs")


def handler(event: dict, context: Any) -> None:
    """CFN custom resource handler to seed SQS queue on stack creation."""
    safe_event = {k: v for k, v in event.items() if k != "ResponseURL"}
    print(f"Received event: {json.dumps(safe_event)}")

    if event["RequestType"] == "Delete":
        cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
        return

    try:
        queue_url = event["ResourceProperties"]["QueueUrl"]
        phases_config = json.loads(event["ResourceProperties"]["PhasesConfig"])

        # CRITICAL: Use fixed group ID so all phases queue in order.
        # Different group IDs = parallel processing = broken FIFO ordering.
        message_group_id = "ecommerce-phases"
        sent_messages = []

        for i, phase_config in enumerate(phases_config):
            # Add unique identifier to prevent content-based dedup from blocking
            message_body = json.dumps(
                {
                    "phase": phase_config["phase"],
                    "duration_seconds": phase_config.get("duration_seconds", 60),
                    "demo_mode": True,
                    "sequence": i,
                    "deployment_id": message_group_id,
                }
            )

            response = sqs.send_message(
                QueueUrl=queue_url,
                MessageBody=message_body,
                MessageGroupId=message_group_id,
            )

            sent_messages.append(
                {"phase": phase_config["phase"], "message_id": response["MessageId"]}
            )
            print(
                f"Sent phase {phase_config['phase']} message: {response['MessageId']}"
            )

        cfnresponse.send(
            event,
            context,
            cfnresponse.SUCCESS,
            {"MessageGroupId": message_group_id, "MessageCount": len(sent_messages)},
        )

    except Exception as e:
        print(f"Error: {e}")
        cfnresponse.send(event, context, cfnresponse.FAILED, {"Error": str(e)})
