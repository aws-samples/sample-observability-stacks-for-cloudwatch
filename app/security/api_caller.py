"""
API Caller Lambda — makes real AWS API calls to generate CloudTrail events
and structured application logs for security simulation.

Invoked by the Orchestrator with:
    { "phase": "baseline"|"escalation"|"cleanup", "actor_id": str }

Phase-to-actions mapping:
  - baseline:     ec2:DescribeInstances, s3:ListBuckets
  - escalation:   iam:CreateUser, iam:AttachUserPolicy, ec2:CreateSecurityGroup
  - cleanup:      logs:DeleteLogGroup, cloudtrail:StopLogging, cloudtrail:DeleteTrail

API calls are expected to fail with AccessDenied in most cases — that is
intentional, as the failures still generate CloudTrail events for
demonstration purposes.
"""

import json
import os
import random
import time
import uuid
from datetime import UTC, datetime
from typing import Any

import boto3
from botocore.exceptions import ClientError
from models import Phase, Severity

REGION = os.environ.get("AWS_REGION", os.environ.get("AWS_DEFAULT_REGION", "us-east-1"))
SERVICE = "api-caller"

# Exponential backoff settings
MAX_RETRIES = 3
BASE_DELAY_SECONDS = 1

ec2_client = boto3.client("ec2", region_name=REGION)
s3_client = boto3.client("s3", region_name=REGION)
logs_client = boto3.client("logs", region_name=REGION)
cloudtrail_client = boto3.client("cloudtrail", region_name=REGION)
iam_client = boto3.client("iam", region_name=REGION)


def _severity_for_phase(phase: str) -> str:
    """Map a phase string to its severity value via the Phase enum."""
    try:
        return Phase(phase).severity.value
    except ValueError:
        return Severity.LOW.value


# Phase → list of (api_action, callable_factory) tuples
# Each callable_factory returns (target_resource, call_fn)
PHASE_ACTIONS = {
    Phase.BASELINE: [
        (
            "ec2:DescribeInstances",
            lambda: (
                f"arn:aws:ec2:{REGION}:*:instance/*",
                lambda: ec2_client.describe_instances(MaxResults=5),
            ),
        ),
        (
            "s3:ListBuckets",
            lambda: (
                "arn:aws:s3:::*",
                lambda: s3_client.list_buckets(),
            ),
        ),
    ],
    Phase.CLEANUP: [
        (
            "logs:DeleteLogGroup",
            lambda: (
                f"arn:aws:logs:{REGION}:*:log-group:/securityops/evidence-trail",
                lambda: logs_client.delete_log_group(
                    logGroupName="/securityops/evidence-trail"
                ),
            ),
        ),
        (
            "cloudtrail:StopLogging",
            lambda: (
                f"arn:aws:cloudtrail:{REGION}:*:trail/securityops-simulated-trail",
                lambda: cloudtrail_client.stop_logging(
                    Name="securityops-simulated-trail"
                ),
            ),
        ),
        (
            "cloudtrail:DeleteTrail",
            lambda: (
                f"arn:aws:cloudtrail:{REGION}:*:trail/securityops-simulated-trail",
                lambda: cloudtrail_client.delete_trail(
                    Name="securityops-simulated-trail"
                ),
            ),
        ),
    ],
}


def _build_escalation_actions() -> list[tuple[str, Any]]:
    """Build escalation actions with a shared username per invocation."""
    username = f"securityops-simulated-{uuid.uuid4().hex[:8]}"
    return [
        (
            "iam:CreateUser",
            lambda: (
                f"arn:aws:iam::*:user/{username}",
                lambda: iam_client.create_user(UserName=username),
            ),
        ),
        (
            "iam:AttachUserPolicy",
            lambda: (
                f"arn:aws:iam::*:user/{username}",
                lambda: iam_client.attach_user_policy(
                    UserName=username,
                    PolicyArn="arn:aws:iam::aws:policy/AdministratorAccess",
                ),
            ),
        ),
        (
            "ec2:CreateSecurityGroup",
            lambda: (
                f"arn:aws:ec2:{REGION}:*:security-group/*",
                lambda: ec2_client.create_security_group(
                    GroupName=f"securityops-simulated-sg-{uuid.uuid4().hex[:8]}",
                    Description="SecurityOps simulated security group",
                ),
            ),
        ),
    ]


def _now_iso() -> str:
    now = datetime.now(UTC)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def _log(
    level: str,
    action: str,
    api_action: str,
    target_resource: str,
    actor_id: str,
    phase: str,
) -> None:
    """Emit a structured JSON log line to stdout."""
    entry = {
        "timestamp": _now_iso(),
        "level": level,
        "service": SERVICE,
        "action": action,
        "api_action": api_action,
        "target_resource": target_resource,
        "actor_id": actor_id,
        "phase": phase,
        "region": REGION,
        "severity": _severity_for_phase(phase),
        "simulated": True,
    }
    print(json.dumps(entry))


def _call_with_backoff(call_fn: Any, api_action: str) -> tuple[bool, str | None]:
    """Execute call_fn with exponential backoff on throttling. Returns (success, error)."""
    for attempt in range(MAX_RETRIES + 1):
        try:
            call_fn()
            return True, None
        except ClientError as e:
            error_code = e.response["Error"]["Code"]
            if error_code == "Throttling" and attempt < MAX_RETRIES:
                delay = random.uniform(0, BASE_DELAY_SECONDS * (2**attempt))
                time.sleep(delay)
                continue
            return False, str(e)
        except Exception as e:
            return False, str(e)
    return False, "Max retries exceeded"


def handler(event: dict, context: Any) -> dict[str, Any]:
    phase = event.get("phase", "baseline")
    actor_id = event.get("actor_id", "unknown-actor")

    action_defs = (
        _build_escalation_actions()
        if phase == Phase.ESCALATION.value
        else PHASE_ACTIONS.get(phase, PHASE_ACTIONS[Phase.BASELINE])
    )
    actions_performed = 0

    _log("INFO", "phase_started", f"phase:{phase}", "N/A", actor_id, phase)

    for api_action, factory in action_defs:
        target_resource, call_fn = factory()
        action_name = api_action.split(":")[-1]

        _log("INFO", action_name, api_action, target_resource, actor_id, phase)

        success, error = _call_with_backoff(call_fn, api_action)
        actions_performed += 1

        if success:
            _log(
                "INFO",
                f"{action_name}_succeeded",
                api_action,
                target_resource,
                actor_id,
                phase,
            )
        else:
            level = (
                "WARN"
                if phase in (Phase.ESCALATION.value, Phase.CLEANUP.value)
                else "INFO"
            )
            _log(
                level,
                f"{action_name}_failed",
                api_action,
                target_resource,
                actor_id,
                phase,
            )

    _log("INFO", "phase_completed", f"phase:{phase}", "N/A", actor_id, phase)

    return {
        "api_actions_performed": actions_performed,
        "phase": phase,
        "actor_id": actor_id,
    }
