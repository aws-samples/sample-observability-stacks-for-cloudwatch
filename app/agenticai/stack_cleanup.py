import contextlib
import json
import os
import time
from typing import Any

import boto3
import cfnresponse

STACK_NAME = os.environ["STACK_NAME"]

LAMBDA_LOG_PREFIXES = [
    f"/aws/lambda/{STACK_NAME}-",
    f"/aws/lambda/{STACK_NAME[:-1]}",
    "/aws/lambda/cwsyn-agenticai-",
]

AGENTCORE_LOG_PREFIXES = [
    f"/aws/bedrock-agentcore/runtimes/{STACK_NAME}",
    f"/aws/bedrock-agentcore/evaluations/results/{STACK_NAME}",
]

CODEBUILD_LOG_PREFIXES = [
    f"/aws/codebuild/{STACK_NAME}-",
]

CANARY_NAME = "agenticai-agent-health"


def find_log_groups_by_prefix(logs_client: Any, prefix: str) -> list[str]:
    groups = []
    paginator = logs_client.get_paginator("describe_log_groups")
    for page in paginator.paginate(logGroupNamePrefix=prefix):
        for lg in page.get("logGroups", []):
            groups.append(lg["logGroupName"])
    return groups


def handler(event: dict, context: Any) -> None:
    safe_event = {k: v for k, v in event.items() if k != "ResponseURL"}
    print(f"Received event: {json.dumps(safe_event)}")

    if event["RequestType"] != "Delete":
        cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
        return

    logs_client = boto3.client("logs")
    synthetics_client = boto3.client("synthetics")

    # Step 1: Stop the canary so it doesn't write new artifacts during deletion
    try:
        synthetics_client.stop_canary(Name=CANARY_NAME)
        print(f"Stopped canary: {CANARY_NAME}")
    except Exception as e:
        print(f"Could not stop canary (may already be stopped): {e}")

    # Step 2: Delete all log groups
    all_prefixes = LAMBDA_LOG_PREFIXES + AGENTCORE_LOG_PREFIXES + CODEBUILD_LOG_PREFIXES
    to_delete = set()

    for prefix in all_prefixes:
        found = find_log_groups_by_prefix(logs_client, prefix)
        to_delete.update(found)
        if found:
            print(f"Found {len(found)} log groups with prefix {prefix}")

    print(f"Total log groups to delete: {len(to_delete)}")

    OWN_LOG_GROUP = f"/aws/lambda/{STACK_NAME}-stack-cleanup"

    deleted = []
    for lg in sorted(to_delete):
        try:
            logs_client.delete_log_group(logGroupName=lg)
            deleted.append(lg)
            print(f"Deleted: {lg}")
        except logs_client.exceptions.ResourceNotFoundException:
            print(f"Already gone: {lg}")
        except Exception as e:
            print(f"Failed to delete {lg}: {e}")

    cfnresponse.send(
        event,
        context,
        cfnresponse.SUCCESS,
        {
            "DeletedCount": str(len(deleted)),
            "Deleted": json.dumps(deleted),
        },
    )

    # Drain the Logs agent so buffered prints don't recreate the log group.
    time.sleep(60)

    # Final self-delete catches any recreation during the drain.
    with contextlib.suppress(Exception):
        logs_client.delete_log_group(logGroupName=OWN_LOG_GROUP)
