"""
Orchestrator Lambda — SQS FIFO queue event handler that dispatches scenario
phases to the appropriate executor Lambda (Network Scanner or API Caller).

Trigger: SQS FIFO queue (batch size 1)

For each executor in the phase message:
  - Determines the Lambda ARN and victim IP from environment variables
  - Builds the invocation payload based on executor type
  - Invokes the executor Lambda via boto3
  - On failure: logs error details and continues (does NOT re-raise)
"""

import json
import os
import time
from datetime import UTC, datetime
from typing import Any

import boto3
from models import EXECUTOR_ENV_KEYS, ExecutorType, Phase, build_scenario

REGION = os.environ.get("AWS_REGION", os.environ.get("AWS_DEFAULT_REGION", "us-east-1"))

VICTIM_IP_KEY = "VICTIM_IP"

# SQS re-queuing configuration
PHASE_QUEUE_URL = os.environ.get("PHASE_QUEUE_URL", "")
MESSAGE_GROUP_ID = "securityops-phases"


REQUEUE_DELAY_SECONDS = 15

sqs_client = boto3.client("sqs", region_name=REGION)
lambda_client = boto3.client("lambda", region_name=REGION)


def _now_iso() -> str:
    now = datetime.now(UTC)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def _log(
    level: str,
    message: str,
    current_phase: str = "unknown",
    phase_number: str = "unknown",
    **extra: Any,
) -> None:
    """Emit a structured JSON log line to stdout."""
    entry = {
        "timestamp": _now_iso(),
        "level": level,
        "service": "orchestrator",
        "message": message,
        "current_phase": current_phase,
        "phase_number": phase_number,
        "region": REGION,
    }
    entry.update(extra)
    print(json.dumps(entry))


def _build_payload(
    executor_type: str,
    phase: str,
    region: str,
    params: dict[str, Any],
) -> dict[str, Any]:
    """Build the invocation payload based on executor type."""
    if executor_type == ExecutorType.NETWORK_SCANNER.value:
        victim_ip = os.environ.get(VICTIM_IP_KEY)
        if not victim_ip:
            _log(
                "ERROR",
                "missing_victim_ip",
                current_phase=phase,
                phase_number="unknown",
                env_key=VICTIM_IP_KEY,
            )
            return {"phase": phase}
        payload = {
            "phase": phase,
            "target_ip": victim_ip,
        }
        # Pass through 'ports' (discrete list) or 'port_range' (contiguous range)
        if "ports" in params:
            payload["ports"] = params["ports"]
        elif "port_range" in params:
            payload["port_range"] = params["port_range"]
        return payload
    elif executor_type == ExecutorType.API_CALLER.value:
        return {
            "phase": phase,
            "actor_id": params.get("actor_id", "unknown-actor"),
        }
    else:
        return {"phase": phase}


def _invoke_executor(
    executor: dict[str, Any],
    phase: str,
    region: str,
    phase_number: str,
) -> bool:
    """Invoke a single executor Lambda. Returns True on success, False on failure."""
    executor_type = executor["type"]
    params = executor.get("params", {})

    try:
        env_key = EXECUTOR_ENV_KEYS.get(ExecutorType(executor_type))
    except ValueError:
        env_key = None

    if not env_key:
        _log(
            "ERROR",
            "unknown_executor_type",
            current_phase=phase,
            phase_number=phase_number,
            executor_type=executor_type,
            region=region,
            phase=phase,
        )
        return False

    function_arn = os.environ.get(env_key, "")
    if not function_arn:
        _log(
            "ERROR",
            "missing_function_arn",
            current_phase=phase,
            phase_number=phase_number,
            env_key=env_key,
            executor_type=executor_type,
            region=region,
            phase=phase,
        )
        return False

    payload = _build_payload(executor_type, phase, region, params)

    try:
        client = lambda_client
        response = client.invoke(
            FunctionName=function_arn,
            InvocationType="Event",  # async — don't wait for response
            Payload=json.dumps(payload),
        )
        status_code = response.get("StatusCode", 0)
        _log(
            "INFO",
            "executor_invoked",
            current_phase=phase,
            phase_number=phase_number,
            executor_type=executor_type,
            region=region,
            phase=phase,
            function_arn=function_arn,
            status_code=status_code,
        )
        return True

    except Exception as e:
        _log(
            "ERROR",
            "executor_invocation_failed",
            current_phase=phase,
            phase_number=phase_number,
            executor_type=executor_type,
            region=region,
            phase=phase,
            function_arn=function_arn,
            error=str(e),
        )
        return False


def _queue_next_phase(current_phase: str, current_sequence: int) -> bool:
    """Send the next phase message to the Phase Queue. Returns True on success.

    By default, only baseline runs in a continuous loop. Simulated attack phases
    (reconnaissance, escalation, cleanup) only run on user injection through the CLI.
    """
    next_phase = Phase.BASELINE
    next_sequence = current_sequence + 1

    message_body = json.dumps(
        {
            "phase": next_phase.value,
            "sequence": next_sequence,
            "deployment_id": MESSAGE_GROUP_ID,
        }
    )

    try:
        time.sleep(REQUEUE_DELAY_SECONDS)
        sqs_client.send_message(
            QueueUrl=PHASE_QUEUE_URL,
            MessageBody=message_body,
            MessageGroupId=MESSAGE_GROUP_ID,
        )
        _log(
            "INFO",
            "next_phase_queued",
            current_phase=current_phase,
            next_phase=next_phase.value,
            sequence=next_sequence,
        )
        return True
    except Exception as e:
        _log(
            "ERROR",
            "failed_to_queue_next_phase",
            current_phase=current_phase,
            queue_url=PHASE_QUEUE_URL,
            phase=next_phase.value,
            error=str(e),
        )
        return False


def handler(event: dict, context: Any) -> dict[str, Any]:
    """SQS event handler — processes one phase message per invocation."""
    total_phases = len(event.get("Records", []))

    for record in event.get("Records", []):
        body = json.loads(record["body"])
        phase = body.get("phase", "unknown")
        sequence = body.get("sequence", -1)

        scenario = build_scenario(REGION)
        phase_config = next((sc for sc in scenario if sc.phase.value == phase), None)
        if phase_config:
            executors = [
                {
                    "type": e.type.value,
                    "regions": e.regions,
                    "params": {**e.params, "actor_id": e.actor_id},
                }
                for e in phase_config.executors
            ]
        else:
            executors = []

        try:
            phase_enum = Phase(phase)
        except ValueError:
            phase_enum = None
        description = phase_enum.description if phase_enum else "Unknown phase"

        phase_num = f"phase-{sequence}"

        _log(
            "INFO",
            "phase_started",
            current_phase=phase,
            phase_number=phase_num,
            sequence=sequence,
            executor_count=len(executors),
            phase_description=description,
            total_phases_in_batch=total_phases,
        )

        success_count = 0
        failure_count = 0

        for executor in executors:
            executor_type = executor.get("type", "unknown")
            regions = executor.get("regions", [])

            _log(
                "INFO",
                "dispatching_executor",
                current_phase=phase,
                phase_number=phase_num,
                executor_type=executor_type,
                target_regions=regions,
            )

            for region in regions:
                actual_region = REGION if region == "current" else region
                result = _invoke_executor(executor, phase, actual_region, phase_num)
                if result:
                    success_count += 1
                else:
                    failure_count += 1

        _log(
            "INFO",
            "phase_completed",
            current_phase=phase,
            phase_number=phase_num,
            sequence=sequence,
            executors_succeeded=success_count,
            executors_failed=failure_count,
            phase_description=description,
        )

        # Continuous loop: re-queue next phase unless this was an injected message
        if body.get("injected"):
            _log(
                "INFO",
                "skipping_requeue_injected",
                current_phase=phase,
                phase_number=phase_num,
                sequence=sequence,
            )
        else:
            _queue_next_phase(phase, sequence)

    return {"statusCode": 200}
