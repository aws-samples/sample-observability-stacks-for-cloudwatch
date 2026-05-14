import contextlib
import json
import time
from typing import Any

import boto3
import cfnresponse

# Exact log groups created by the CDK stack
EXACT_LOG_GROUPS = [
    "/securityops/vpc-flow-logs",
    "/securityops/network-scanner",
    "/securityops/api-caller",
    "/securityops/cloudtrail",
]

# Prefixes for Lambda execution log groups auto-created by AWS
LAMBDA_LOG_PREFIXES = [
    "/aws/lambda/securityops-",
    "/aws/lambda/SecurityOpsSampleApplica",
]

# Lambda functions that may be running during teardown
LAMBDA_FUNCTION_NAMES = [
    "securityops-orchestrator",
    "securityops-network-scanner",
    "securityops-api-caller",
]

sqs_client = boto3.client("sqs")
lambda_client = boto3.client("lambda")
logs_client = boto3.client("logs")


def find_log_groups_by_prefix(logs_client: Any, prefix: str) -> list[str]:
    groups = []
    paginator = logs_client.get_paginator("describe_log_groups")
    for page in paginator.paginate(logGroupNamePrefix=prefix):
        for lg in page.get("logGroups", []):
            groups.append(lg["logGroupName"])
    return groups


def purge_queue(sqs_client: Any, queue_url: str) -> None:
    try:
        sqs_client.purge_queue(QueueUrl=queue_url)
        print(f"Purged queue: {queue_url}")
    except Exception as e:
        print(f"Failed to purge queue: {e}")


def disable_event_source(lambda_client: Any, function_name: str) -> None:
    try:
        mappings = lambda_client.list_event_source_mappings(FunctionName=function_name)
        for m in mappings.get("EventSourceMappings", []):
            if m.get("State") in ("Enabled", "Enabling"):
                lambda_client.update_event_source_mapping(UUID=m["UUID"], Enabled=False)
                print(f"Disabled event source mapping {m['UUID']} for {function_name}")
    except Exception as e:
        print(f"Failed to disable event source for {function_name}: {e}")


def wait_for_lambdas_idle(
    lambda_client: Any,
    function_names: list[str],
    drain_seconds: int = 300,
) -> None:
    """Throttle all Lambdas then wait for in-flight invocations to finish.

    drain_seconds should be >= the longest Lambda timeout (5 min = 300s for
    the securityops-orchestrator). After setting reserved concurrency to 0,
    no NEW invocations can start, but in-flight ones keep running until they
    finish or hit their own timeout.
    """
    for fn in function_names:
        try:
            lambda_client.put_function_concurrency(
                FunctionName=fn, ReservedConcurrentExecutions=0
            )
            print(f"Throttled {fn}")
        except lambda_client.exceptions.ResourceNotFoundException:
            print(f"Function {fn} not found, skipping")
        except Exception as e:
            print(f"Could not throttle {fn}: {e}")

    print(f"Waiting {drain_seconds}s for in-flight executions to drain...")
    time.sleep(drain_seconds)
    print("Drain wait complete.")


def handler(event: dict, context: Any) -> None:
    safe_event = {k: v for k, v in event.items() if k != "ResponseURL"}
    print(f"Received event: {json.dumps(safe_event)}")

    if event["RequestType"] != "Delete":
        cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
        return

    props = event.get("ResourceProperties", {})
    queue_url = props.get("QueueUrl", "")
    orchestrator_fn = props.get("OrchestratorFunctionName", "")

    # Step 1: Purge the SQS queue
    if queue_url:
        purge_queue(sqs_client, queue_url)

    # Step 2: Disable the SQS event source on the orchestrator
    if orchestrator_fn:
        disable_event_source(lambda_client, orchestrator_fn)

    # Step 3: Wait for in-flight Lambda executions to finish
    wait_for_lambdas_idle(lambda_client, LAMBDA_FUNCTION_NAMES)

    # Step 4: Delete all log groups
    deleted = []
    to_delete = set(EXACT_LOG_GROUPS)

    for prefix in LAMBDA_LOG_PREFIXES:
        found = find_log_groups_by_prefix(logs_client, prefix)
        to_delete.update(found)
        if found:
            print(f"Found {len(found)} log groups with prefix {prefix}")

    print(f"Total log groups to delete: {len(to_delete)}")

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

    # Delete our own log group last. With systemLogLevel=WARN the Lambda
    # runtime won't write START/END/REPORT after this, so CloudWatch
    # won't recreate the log group.
    with contextlib.suppress(Exception):
        logs_client.delete_log_group(
            logGroupName="/aws/lambda/securityops-stack-cleanup"
        )
