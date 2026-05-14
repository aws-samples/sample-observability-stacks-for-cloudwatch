import json
import random
import time
import uuid
from datetime import UTC, datetime
from typing import Any

# SYNTHETIC DATA ONLY — JWT tokens (jwt-{uuid}) and user IDs are simulated.
# No real authentication or credentials are involved.


def log_structured(
    level: str,
    service: str,
    action: str,
    correlation_id: str,
    message: str = "",
    **kwargs: Any,
) -> None:
    """Emit a structured JSON log entry."""
    entry = {
        "timestamp": datetime.now(UTC).isoformat(),
        "level": level,
        "service": service,
        "correlation_id": correlation_id,
        "action": action,
        "message": f"[{level.upper()}] {message}" if message else "",
        **kwargs,
    }
    print(json.dumps(entry))


def emit_emf_metric(
    service: str,
    metric_name: str,
    value: float,
    unit: str,
    dimensions: dict[str, str] | None = None,
    **properties: Any,
) -> None:
    """Emit a CloudWatch EMF metric."""
    emf = {
        "_aws": {
            "Timestamp": int(datetime.now(UTC).timestamp() * 1000),
            "CloudWatchMetrics": [
                {
                    "Namespace": "Microservices",
                    "Dimensions": [
                        ["Service"] + (list(dimensions.keys()) if dimensions else [])
                    ],
                    "Metrics": [{"Name": metric_name, "Unit": unit}],
                }
            ],
        },
        "Service": service,
        metric_name: value,
        **properties,
    }
    if dimensions:
        emf.update(dimensions)
    print(json.dumps(emf))


def handler(event: dict, context: Any) -> dict[str, Any]:
    """Auth Lambda - authenticates users with injection support."""
    start = time.time()

    user_id = event.get("user_id", "unknown")
    correlation_id = event.get("correlation_id", f"corr-{uuid.uuid4().hex[:8]}")
    session_id = event.get("session_id", f"sess-{uuid.uuid4().hex[:8]}")

    # Injection parameters (loose bounds to prevent extreme values)
    block_user = event.get("block_user", None)
    inject_error_rate = max(0.0, min(1.0, float(event.get("inject_error_rate", 0.05))))
    inject_latency_ms = max(0, min(30000, int(event.get("inject_latency_ms", 0))))
    inject_failure_reason = event.get("inject_failure_reason", None)

    log_structured(
        "INFO",
        "auth",
        "auth_request_received",
        correlation_id,
        message=f"Authentication request received for user {user_id}",
        user_id=user_id,
        session_id=session_id,
    )

    # Inject extra latency if requested
    if inject_latency_ms > 0:
        actual_latency = inject_latency_ms + random.randint(-200, 500)
        time.sleep(max(0, actual_latency) / 1000)

    # Variable processing time (50-150ms)
    time.sleep(random.uniform(0.05, 0.15))

    # Check if user is blocked (fraud prevention)
    if block_user and user_id == block_user:
        latency = int((time.time() - start) * 1000)
        log_structured(
            "WARN",
            "auth",
            "auth_blocked",
            correlation_id,
            message=f"Authentication blocked for user {user_id} due to fraud prevention",
            user_id=user_id,
            reason="fraud_prevention",
            latency_ms=latency,
            session_id=session_id,
        )

        emit_emf_metric(
            "auth",
            "Latency",
            latency,
            "Milliseconds",
            dimensions={"Action": "authenticate"},
        )
        emit_emf_metric(
            "auth", "BlockedCount", 1, "Count", dimensions={"Action": "authenticate"}
        )

        return {
            "auth_success": False,
            "error": "user_blocked",
            "reason": "fraud_prevention",
            "correlation_id": correlation_id,
            "session_id": session_id,
        }

    # Simulate auth issues
    if random.random() < inject_error_rate:
        reason = (
            inject_failure_reason
            if inject_failure_reason
            else random.choice(
                [
                    "invalid_credentials",
                    "account_locked",
                    "session_expired",
                    "mfa_required",
                ]
            )
        )
        latency = int((time.time() - start) * 1000)

        if inject_failure_reason:
            # System error — service itself failed (e.g., identity provider unavailable)
            log_structured(
                "ERROR",
                "auth",
                "auth_error",
                correlation_id,
                message=f"Auth service error for user {user_id}: {reason}",
                user_id=user_id,
                reason=reason,
                latency_ms=latency,
                session_id=session_id,
            )
            emit_emf_metric(
                "auth",
                "Latency",
                latency,
                "Milliseconds",
                dimensions={"Action": "authenticate"},
            )
            emit_emf_metric(
                "auth", "ErrorCount", 1, "Count", dimensions={"Action": "authenticate"}
            )
        else:
            # User rejected — service worked correctly (e.g., wrong password)
            log_structured(
                "WARN",
                "auth",
                "auth_rejected",
                correlation_id,
                message=f"Authentication rejected for user {user_id}: {reason}",
                user_id=user_id,
                reason=reason,
                latency_ms=latency,
                session_id=session_id,
            )
            emit_emf_metric(
                "auth",
                "Latency",
                latency,
                "Milliseconds",
                dimensions={"Action": "authenticate"},
            )
            emit_emf_metric(
                "auth",
                "RejectedCount",
                1,
                "Count",
                dimensions={"Action": "authenticate"},
            )

        return {
            "auth_success": False,
            "error": reason,
            "correlation_id": correlation_id,
            "session_id": session_id,
        }

    # Success
    token = f"jwt-{uuid.uuid4().hex}"
    latency = int((time.time() - start) * 1000)

    log_structured(
        "INFO",
        "auth",
        "auth_success",
        correlation_id,
        message=f"User {user_id} authenticated successfully",
        user_id=user_id,
        latency_ms=latency,
        session_id=session_id,
    )

    emit_emf_metric(
        "auth",
        "Latency",
        latency,
        "Milliseconds",
        dimensions={"Action": "authenticate"},
    )
    emit_emf_metric(
        "auth", "SuccessCount", 1, "Count", dimensions={"Action": "authenticate"}
    )

    return {
        "auth_success": True,
        "token": token,
        "user_id": user_id,
        "correlation_id": correlation_id,
        "session_id": session_id,
    }
