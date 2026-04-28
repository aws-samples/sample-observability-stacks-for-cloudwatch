import json
import os
import random
import time
import uuid
from datetime import UTC, datetime

import boto3

lambda_client = boto3.client("lambda")
sqs_client = boto3.client("sqs")

AUTH_FUNCTION = os.environ.get("AUTH_FUNCTION_NAME", "")
ORDERS_FUNCTION = os.environ.get("ORDERS_FUNCTION_NAME", "")
PAYMENTS_FUNCTION = os.environ.get("PAYMENTS_FUNCTION_NAME", "")
AUDIT_FUNCTION = os.environ.get("AUDIT_FUNCTION_NAME", "")
SEARCH_FUNCTION = os.environ.get("SEARCH_FUNCTION_NAME", "")
PHASE_QUEUE_URL = os.environ.get("PHASE_QUEUE_URL", "")

USER_POOL = [f"user-{i:04d}" for i in range(400)]


def log_structured(level, service, action, correlation_id, message="", **kwargs):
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


def emit_emf_metric(service, metric_name, value, unit, dimensions=None, **properties):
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


def invoke_lambda(function_name, payload):
    """Synchronously invoke a Lambda function and return its response."""
    start = time.time()
    try:
        response = lambda_client.invoke(
            FunctionName=function_name,
            InvocationType="RequestResponse",
            Payload=json.dumps(payload),
        )
        result = json.loads(response["Payload"].read())
        latency = int((time.time() - start) * 1000)
        return result, latency, None
    except Exception as e:
        latency = int((time.time() - start) * 1000)
        return None, latency, str(e)


def invoke_lambda_async(function_name, payload):
    """Asynchronously invoke a Lambda function (fire-and-forget)."""
    try:
        lambda_client.invoke(
            FunctionName=function_name,
            InvocationType="Event",
            Payload=json.dumps(payload),
        )
    except Exception as e:
        log_structured(
            "WARN",
            "users",
            "async_invoke_failed",
            "system",
            message=f"Async invocation of {function_name} failed: {str(e)}",
            function=function_name,
            error=str(e),
        )


def get_random_interval(phase):
    """Generate interval based on phase - faster during alarm trigger."""
    if phase == 3:  # Alarm trigger - rapid fire
        return random.uniform(0.05, 0.2)
    r = random.random()
    if r < 0.4:
        return random.uniform(0.1, 0.5)
    elif r < 0.8:
        return random.uniform(0.5, 1.2)
    else:
        return random.uniform(1.2, 2.0)


def pick_next_phase():
    """Baseline (phase 1) runs continuously. Simulation phases (2, 3) are
    injected on-demand via the CLI and run once before returning to baseline."""
    return 1


# Per-phase durations in seconds
PHASE_DURATIONS = {1: 25, 2: 70, 3: 65}


def get_phase_duration(phase):
    """Return the execution duration for a given phase."""
    return PHASE_DURATIONS.get(phase, 25)


def queue_next_phase(message_group_id, sequence_num, count=1):
    """Queue the next phase message(s) to continue the loop.

    Args:
        message_group_id: FIFO group ID for ordering
        sequence_num: Current sequence number
        count: Number of messages to queue (default 1, use 2 to ensure queue never empties)
    """
    if not PHASE_QUEUE_URL:
        log_structured(
            "ERROR",
            "users",
            "queue_not_configured",
            "system",
            message="Phase execution queue URL not configured, cannot queue next phase - QUEUE WILL BECOME EMPTY!",
            error="PHASE_QUEUE_URL environment variable not set",
        )
        return None

    queued_messages = []

    for i in range(count):
        next_phase = pick_next_phase()
        message_body = json.dumps(
            {
                "phase": next_phase,
                "duration_seconds": get_phase_duration(next_phase),
                "demo_mode": True,
                "sequence": sequence_num + i,
                "message_group_id": message_group_id,
                "continuous": True,  # Flag to indicate this is part of continuous loop
            }
        )

        try:
            response = sqs_client.send_message(
                QueueUrl=PHASE_QUEUE_URL,
                MessageBody=message_body,
                MessageGroupId=message_group_id,
            )
            queued_messages.append(response)
            log_structured(
                "INFO",
                "users",
                "next_phase_queued",
                "system",
                message=f"Successfully queued next phase {next_phase} (sequence {sequence_num + i})",
                next_phase=next_phase,
                sequence=sequence_num + i,
                message_id=response["MessageId"],
                queue_url=PHASE_QUEUE_URL,
            )
        except Exception as e:
            log_structured(
                "ERROR",
                "users",
                "queue_next_phase_failed",
                "system",
                message=f"CRITICAL: Failed to queue next phase {i + 1}/{count}: {str(e)} - QUEUE MAY BECOME EMPTY!",
                error=str(e),
                sequence=sequence_num + i,
                next_phase=next_phase,
                queue_url=PHASE_QUEUE_URL,
            )
            # Continue trying to queue remaining messages even if one fails

    if not queued_messages:
        log_structured(
            "ERROR",
            "users",
            "no_messages_queued",
            "system",
            message=f"CRITICAL: Failed to queue any of {count} messages - QUEUE WILL BECOME EMPTY!",
            requested_count=count,
            queue_url=PHASE_QUEUE_URL,
        )

    return queued_messages if queued_messages else None


def get_phase(elapsed, demo_mode):
    """Determine current phase based on elapsed time (4 minute total)."""
    if not demo_mode:
        return 0  # Normal mode
    if elapsed < 60:  # 0-1 min: Normal operations
        return 1
    elif elapsed < 150:  # 1-2.5 min: Payment degradation
        return 2
    else:  # 2.5+: Alarm trigger
        return 3


def get_injection_params(phase):
    """Get injection parameters for current phase."""
    if phase == 2:  # Payment degradation
        return {"inject_gateway_fail": "gateway_alpha"}
    elif phase == 3:  # Auth service degradation — identity provider unavailable
        return {
            "inject_auth_error_rate": 0.70,
            "inject_auth_latency_ms": 2500,
            "inject_auth_failure_reason": "identity_provider_unavailable",
        }
    return {}


def run_user_flow(user_id, session_id, inject_params):
    """Run a realistic e-commerce flow: search -> auth -> orders -> payments -> audit."""
    correlation_id = f"corr-{uuid.uuid4().hex[:8]}"
    flow_start = time.time()

    log_structured(
        "INFO",
        "users",
        "flow_start",
        correlation_id,
        message=f"Starting checkout flow for user {user_id}",
        user_id=user_id,
        session_id=session_id,
    )

    # Step 1: Search (anonymous - no auth required)
    search_latency = 0
    if SEARCH_FUNCTION:
        search_payload = {
            "user_id": user_id,
            "correlation_id": correlation_id,
        }
        search_result, search_latency, search_error = invoke_lambda(
            SEARCH_FUNCTION, search_payload
        )

        if (
            search_error
            or not search_result
            or search_result.get("status") != "success"
        ):
            log_structured(
                "WARN",
                "users",
                "search_failed",
                correlation_id,
                message=f"Product search failed for user {user_id}: {search_error or 'unknown'}",
                user_id=user_id,
                error=search_error or "unknown",
            )
            # Search failure is non-blocking - user can still proceed

    # Step 2: Auth (login to purchase)
    auth_inject = {k: v for k, v in inject_params.items() if k.startswith("inject_")}
    # Map auth-specific injection params to what auth_handler expects
    auth_payload = {
        "user_id": user_id,
        "correlation_id": correlation_id,
        "session_id": session_id,
    }

    if "inject_auth_error_rate" in auth_inject:
        auth_payload["inject_error_rate"] = auth_inject["inject_auth_error_rate"]
    if "inject_auth_latency_ms" in auth_inject:
        auth_payload["inject_latency_ms"] = auth_inject["inject_auth_latency_ms"]
    if "inject_auth_failure_reason" in auth_inject:
        auth_payload["inject_failure_reason"] = auth_inject[
            "inject_auth_failure_reason"
        ]

    auth_result, auth_latency, auth_error = invoke_lambda(AUTH_FUNCTION, auth_payload)

    if auth_error or not auth_result or not auth_result.get("auth_success"):
        log_structured(
            "ERROR",
            "users",
            "auth_failed",
            correlation_id,
            message=f"Authentication failed for user {user_id} during checkout",
            user_id=user_id,
            error=auth_error or auth_result.get("error", "unknown"),
        )
        return False

    # Step 3: Orders (add to cart and checkout)
    orders_payload = {
        "user_id": user_id,
        "auth_token": auth_result.get("token"),
        "correlation_id": correlation_id,
        "session_id": session_id,
    }
    orders_result, orders_latency, orders_error = invoke_lambda(
        ORDERS_FUNCTION, orders_payload
    )

    if orders_error or not orders_result or orders_result.get("status") != "created":
        log_structured(
            "ERROR",
            "users",
            "orders_failed",
            correlation_id,
            message=f"Order creation failed for user {user_id}",
            user_id=user_id,
            error=orders_error or orders_result.get("error", "unknown"),
        )
        return False

    # Step 4: Payments (process payment)
    payments_payload = {
        "order_id": orders_result.get("order_id"),
        "amount": orders_result.get("total"),
        "correlation_id": correlation_id,
        "user_id": user_id,
        "session_id": session_id,
    }
    # Only pass payment-specific injection params
    for k in ("inject_gateway_fail",):
        if k in inject_params:
            payments_payload[k] = inject_params[k]
    payments_result, payments_latency, payments_error = invoke_lambda(
        PAYMENTS_FUNCTION, payments_payload
    )

    if (
        payments_error
        or not payments_result
        or payments_result.get("status") != "completed"
    ):
        log_structured(
            "ERROR",
            "users",
            "payments_failed",
            correlation_id,
            message=f"Payment failed for user {user_id} on order {orders_result.get('order_id')}",
            user_id=user_id,
            error=payments_error or payments_result.get("error", "unknown"),
            order_id=orders_result.get("order_id"),
        )
        return False

    # Success - calculate total latency
    total_latency = int((time.time() - flow_start) * 1000)

    log_structured(
        "INFO",
        "users",
        "checkout_complete",
        correlation_id,
        message=f"Checkout completed for user {user_id}: order {orders_result.get('order_id')} (${orders_result.get('total')}) in {total_latency}ms",
        user_id=user_id,
        order_id=orders_result.get("order_id"),
        transaction_id=payments_result.get("transaction_id"),
        order_value=orders_result.get("total"),
        search_latency_ms=search_latency,
        auth_latency_ms=auth_latency,
        orders_latency_ms=orders_latency,
        payments_latency_ms=payments_latency,
        total_latency_ms=total_latency,
    )

    # Step 5: Audit log (async - compliance)
    if AUDIT_FUNCTION:
        audit_payload = {
            "correlation_id": correlation_id,
            "user_id": user_id,
            "event_type": "payment_processed",
            "order_id": orders_result.get("order_id"),
            "transaction_id": payments_result.get("transaction_id"),
            "amount": orders_result.get("total"),
        }
        invoke_lambda_async(AUDIT_FUNCTION, audit_payload)

    emit_emf_metric(
        "users",
        "CheckoutLatency",
        total_latency,
        "Milliseconds",
        dimensions={"Action": "checkout"},
    )
    emit_emf_metric(
        "users", "SuccessfulCheckout", 1, "Count", dimensions={"Action": "checkout"}
    )

    return True


def handler(event, context):
    """Users Lambda - orchestrates the demo simulation.

    Supports two modes:
    1. SQS FIFO triggered: Receives phase (1-3) from queue, executes only that phase
    2. Direct invocation with phase: Executes single phase (for testing/manual injection)

    SQS Message Format:
    {
        "phase": 1,           # Required: 1=normal, 2=payment_degradation, 3=alarm_trigger
        "duration_seconds": 60,  # Optional: how long to run this phase (default: 60)
        "demo_mode": true,    # Optional: enable demo mode (default: true for SQS)
        "session_id": "..."   # Optional: correlation ID for tracking
    }
    """

    # Check if this is an SQS event
    if "Records" in event and len(event["Records"]) > 0:
        record = event["Records"][0]
        if record.get("eventSource") == "aws:sqs":
            return handle_sqs_phase_execution(record, context)

    # Check if this is a direct phase invocation
    if "phase" in event:
        return execute_single_phase(event, context)

    # Reject direct invocations without phase - prevents accidental full simulation
    log_structured(
        "ERROR",
        "users",
        "invalid_invocation",
        "system",
        message="Direct Lambda invocation without 'phase' field is not supported. Use SQS queue or provide 'phase' parameter.",
        error="Missing 'phase' field in direct invocation",
    )
    return {
        "statusCode": 400,
        "body": json.dumps(
            {
                "error": "Invalid invocation",
                "message": "This Lambda must be invoked via SQS queue or with a 'phase' parameter (1-3). Direct invocations without phase are not supported.",
            }
        ),
    }


def handle_sqs_phase_execution(record, context):
    """Handle SQS FIFO message - execute a single phase, then queue next."""
    try:
        body = json.loads(record["body"])
        phase = body.get("phase")

        if phase is None:
            log_structured(
                "ERROR",
                "users",
                "sqs_invalid_message",
                "system",
                message="Invalid SQS message: missing 'phase' field in message body",
                error="Missing 'phase' in message body",
                message_id=record.get("messageId"),
            )
            raise ValueError("Missing 'phase' in message body")

        # CRITICAL: Use fixed group ID so all phases queue in order.
        # Different group IDs = parallel processing = broken FIFO ordering.
        message_group_id = "ecommerce-phases"
        sequence_num = body.get("sequence", 0) + 1
        is_injected = body.get("fault_injection", False)

        log_structured(
            "INFO",
            "users",
            "sqs_message_received",
            "system",
            message=f"SQS message received: phase {phase} (sequence {body.get('sequence', 0)}, injected={is_injected})",
            phase=phase,
            sequence=body.get("sequence", 0),
            injected=is_injected,
            message_id=record.get("messageId"),
            message_group_id=message_group_id,
        )

        # IMPORTANT: Queue next phase BEFORE executing current phase
        # This ensures the queue never becomes empty, even if execution fails

        # Only queue next phase for non-injected (continuous loop) messages.
        # Injected phases are one-off — the existing loop already maintains itself.
        if is_injected:
            log_structured(
                "INFO",
                "users",
                "injected_phase_skip_queue",
                "system",
                message=f"Skipping next-phase queue for injected phase {phase} (loop already running)",
                phase=phase,
            )
        else:
            queue_next_phase(message_group_id, sequence_num, count=1)

        # Execute the phase
        result = execute_single_phase(body, context)

        return result

    except json.JSONDecodeError as e:
        log_structured(
            "ERROR",
            "users",
            "sqs_parse_error",
            "system",
            message=f"Failed to parse SQS message body: {str(e)}",
            error=str(e),
            message_id=record.get("messageId"),
        )
        raise


def execute_single_phase(event, context):
    """Execute a single phase of the simulation."""
    phase = event.get("phase")
    duration = min(
        max(1, int(event.get("duration_seconds", 25))), 600
    )  # Clamp 1-600s (10 min max)
    demo_mode = event.get("demo_mode", True)
    session_prefix = event.get("session_id", f"phase-{phase}")

    if phase not in [1, 2, 3]:
        log_structured(
            "ERROR",
            "users",
            "invalid_phase",
            "system",
            message=f"Invalid phase {phase}: must be 1-3",
            phase=phase,
            error="Phase must be 1, 2, or 3",
        )
        return {
            "statusCode": 400,
            "body": json.dumps(
                {
                    "error": "Invalid phase",
                    "message": "Phase must be 1 (normal), 2 (payment_degradation), or 3 (alarm_trigger)",
                }
            ),
        }

    phase_names = {1: "normal", 2: "payment_degradation", 3: "alarm_trigger"}

    log_structured(
        "INFO",
        "users",
        "phase_execution_start",
        "system",
        message=f"Starting phase {phase} ({phase_names[phase]}) for {duration}s",
        phase=phase,
        phase_name=phase_names[phase],
        duration_seconds=duration,
        demo_mode=demo_mode,
    )

    start_time = time.time()
    success_count = 0
    failure_count = 0
    session_count = 0

    inject_params = get_injection_params(phase)

    while (time.time() - start_time) < duration:
        session_count += 1
        session_id = f"{session_prefix}-sess-{session_count:05d}"

        # Phase-specific user selection
        user_id = random.choice(USER_POOL)

        if run_user_flow(user_id, session_id, inject_params):
            success_count += 1
        else:
            failure_count += 1

        interval = get_random_interval(phase)
        time.sleep(interval)

    total = success_count + failure_count
    success_rate = (success_count / total * 100) if total > 0 else 0

    log_structured(
        "INFO",
        "users",
        "phase_execution_complete",
        "system",
        message=f"Phase {phase} ({phase_names[phase]}) completed: {total} flows, {round(success_rate, 2)}% success rate",
        phase=phase,
        phase_name=phase_names[phase],
        total_flows=total,
        successful=success_count,
        failed=failure_count,
        success_rate=round(success_rate, 2),
    )

    emit_emf_metric(
        "users",
        "PhaseFlows",
        total,
        "Count",
        dimensions={"Action": "phase_execution", "Phase": str(phase)},
    )
    emit_emf_metric(
        "users",
        "PhaseSuccessRate",
        success_rate,
        "Percent",
        dimensions={"Action": "phase_execution", "Phase": str(phase)},
    )

    return {
        "statusCode": 200,
        "body": json.dumps(
            {
                "message": f"Phase {phase} ({phase_names[phase]}) complete",
                "phase": phase,
                "phase_name": phase_names[phase],
                "total_flows": total,
                "successful": success_count,
                "failed": failure_count,
                "success_rate": round(success_rate, 2),
            }
        ),
    }


def run_full_simulation(event, context):
    """Legacy mode: Run full 6-minute simulation with all phases."""
    demo_mode = event.get("demo_mode", False)
    duration = event.get("duration_seconds", 360)
    start_time = time.time()

    success_count = 0
    failure_count = 0
    session_count = 0
    current_phase = 0

    log_structured(
        "INFO",
        "users",
        "simulation_start",
        "system",
        message=f"Starting full simulation: {duration}s duration, {len(USER_POOL)} users in pool",
        demo_mode=demo_mode,
        duration_seconds=duration,
        user_pool_size=len(USER_POOL),
    )

    while (time.time() - start_time) < duration:
        elapsed = time.time() - start_time
        phase = get_phase(elapsed, demo_mode)

        if phase != current_phase:
            current_phase = phase
            phase_names = {
                0: "normal",
                1: "normal",
                2: "payment_degradation",
                3: "alarm_trigger",
            }
            log_structured(
                "INFO",
                "users",
                "phase_change",
                "system",
                message=f"Simulation phase changed to {phase_names.get(phase, 'unknown')} at {int(elapsed)}s",
                phase=phase,
                phase_name=phase_names.get(phase, "unknown"),
                elapsed_seconds=int(elapsed),
            )

        session_count += 1
        session_id = f"sess-{session_count:05d}"
        inject_params = get_injection_params(phase)

        user_id = random.choice(USER_POOL)

        if run_user_flow(user_id, session_id, inject_params):
            success_count += 1
        else:
            failure_count += 1

        interval = get_random_interval(phase)
        time.sleep(interval)

    total = success_count + failure_count
    success_rate = (success_count / total * 100) if total > 0 else 0

    log_structured(
        "INFO",
        "users",
        "simulation_complete",
        "system",
        message=f"Simulation completed: {total} flows, {success_count} successful, {round(success_rate, 2)}% success rate",
        demo_mode=demo_mode,
        total_flows=total,
        successful=success_count,
        failed=failure_count,
        success_rate=round(success_rate, 2),
    )

    emit_emf_metric(
        "users", "TotalFlows", total, "Count", dimensions={"Action": "simulation"}
    )
    emit_emf_metric(
        "users",
        "SuccessRate",
        success_rate,
        "Percent",
        dimensions={"Action": "simulation"},
    )

    return {
        "statusCode": 200,
        "body": json.dumps(
            {
                "message": "Simulation complete",
                "demo_mode": demo_mode,
                "total_flows": total,
                "successful": success_count,
                "failed": failure_count,
                "success_rate": round(success_rate, 2),
            }
        ),
    }
