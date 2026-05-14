import contextlib
import json
import time
from typing import Any

import boto3
import cfnresponse

EXACT_LOG_GROUPS = [
    "/ecommerce/users",
    "/ecommerce/auth",
    "/ecommerce/orders",
    "/ecommerce/payments",
    "/ecommerce/search",
    "/ecommerce/audit",
    "/ecommerce/cloudtrail",
]


LAMBDA_LOG_PREFIXES = [
    "/aws/lambda/ecommerce-",
    "/aws/lambda/EcommerceMarketplaceSam",
]


LAMBDA_FUNCTION_NAMES = [
    "ecommerce-users",
    "ecommerce-auth",
    "ecommerce-orders",
    "ecommerce-payments",
    "ecommerce-audit",
    "ecommerce-search",
]

sqs_client = boto3.client("sqs")
lambda_client = boto3.client("lambda")
logs_client = boto3.client("logs")


def find_log_groups_by_prefix(logs_client: Any, prefix: str) -> list[str]:
    """Return all log group names matching the given prefix."""
    groups = []
    paginator = logs_client.get_paginator("describe_log_groups")
    for page in paginator.paginate(logGroupNamePrefix=prefix):
        for lg in page.get("logGroups", []):
            groups.append(lg["logGroupName"])
    return groups


def purge_queue(sqs_client: Any, queue_url: str) -> None:
    """Purge the SQS queue to prevent new Lambda invocations."""
    try:
        sqs_client.purge_queue(QueueUrl=queue_url)
        print(f"Purged queue: {queue_url}")
    except Exception as e:
        print(f"Failed to purge queue: {e}")


def disable_event_source(lambda_client: Any, function_name: str) -> None:
    """Disable SQS event source mappings for a Lambda function."""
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
    drain_seconds: int = 420,
) -> None:
    """Throttle all Lambdas then wait for in-flight invocations to finish.

    drain_seconds should be >= the longest Lambda timeout (7 min = 420s for
    the ecommerce-users orchestrator). After setting reserved concurrency to 0,
    no NEW invocations can start, but in-flight ones keep running until they
    finish or hit their own timeout.
    """
    # Step 1: Immediately throttle every function so no new invocations start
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

    # Step 2: Wait for the full orchestrator timeout so any in-flight
    # invocation has time to finish and flush its logs
    print(f"Waiting {drain_seconds}s for in-flight executions to drain...")
    time.sleep(drain_seconds)
    print("Drain wait complete.")


def handler(event: dict, context: Any) -> None:
    """CFN custom resource handler for cleanup on stack deletion."""
    safe_event = {k: v for k, v in event.items() if k != "ResponseURL"}
    print(f"Received event: {json.dumps(safe_event)}")

    if event["RequestType"] != "Delete":
        cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
        return

    props = event.get("ResourceProperties", {})
    queue_url = props.get("QueueUrl", "")
    orchestrator_fn = props.get("OrchestratorFunctionName", "")

    # Step 1: Purge the SQS queue to stop new messages from triggering Lambdas
    if queue_url:
        purge_queue(sqs_client, queue_url)

    # Step 2: Disable the SQS event source mapping on the orchestrator Lambda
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
        logs_client.delete_log_group(logGroupName="/aws/lambda/ecommerce-stack-cleanup")
