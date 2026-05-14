"""
Scenario Loader Lambda — CloudFormation Custom Resource handler that reads
scenario phase definitions and sends ordered messages to the SQS FIFO queue.

Trigger: Custom Resource (on stack deploy)

On Create/Update: sends only the baseline phase message to the FIFO queue.
On Delete: no-op, returns immediately.

This Lambda is used as the onEventHandler for a CDK cr.Provider Custom Resource.
The Provider framework handles CloudFormation signaling — this handler just returns
a dict on success or raises an exception on failure.
"""

import json
import os
from typing import Any

import boto3
from models import Phase, build_scenario

REGION = os.environ.get("AWS_REGION", os.environ.get("AWS_DEFAULT_REGION", "us-east-1"))
MESSAGE_GROUP_ID = "securityops-phases"

sqs = boto3.client("sqs", region_name=REGION)


def _log(level: str, message: str, **extra: Any) -> None:
    """Emit a structured JSON log line to stdout."""
    entry = {
        "level": level,
        "service": "scenario-loader",
        "message": message,
        "region": REGION,
    }
    entry.update(extra)
    print(json.dumps(entry))


def handler(event: dict, context: Any) -> dict[str, Any]:
    request_type = event.get("RequestType", "Create")
    queue_url = event.get("ResourceProperties", {}).get("QueueUrl", "")

    _log("INFO", "handler_invoked", request_type=request_type, queue_url=queue_url)

    # Delete is a no-op — nothing to clean up
    if request_type == "Delete":
        _log("INFO", "delete_noop")
        return {"PhaseCount": 0, "MessageGroupId": MESSAGE_GROUP_ID}

    # Create and Update seed the baseline phase; simulated attack phases only run on user injection through the CLI
    try:
        scenario = build_scenario(REGION)
        baseline = next(sc for sc in scenario if sc.phase == Phase.BASELINE)

        message_body = {
            "phase": baseline.phase.value,
            "sequence": 0,
            "executors": [
                {
                    "type": e.type.value,
                    "regions": e.regions,
                    "params": {**e.params, "actor_id": e.actor_id},
                }
                for e in baseline.executors
            ],
            "deployment_id": MESSAGE_GROUP_ID,
        }

        sqs.send_message(
            QueueUrl=queue_url,
            MessageBody=json.dumps(message_body),
            MessageGroupId=MESSAGE_GROUP_ID,
        )

        _log("INFO", "phase_message_sent", phase=baseline.phase.value, sequence=0)

        return {"PhaseCount": 1, "MessageGroupId": MESSAGE_GROUP_ID}

    except Exception as e:
        _log("ERROR", "failed_to_send_phases", error=str(e))
        raise
