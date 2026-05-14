import json
import random
import time
import uuid
from datetime import UTC, datetime
from typing import Any

GATEWAYS = ["gateway_alpha", "gateway_beta", "gateway_gamma"]
PAYMENT_METHODS = [
    "credit_card",
    "debit_card",
    "bank_transfer",
    "digital_wallet",
    "prepaid_card",
]
DECLINE_REASONS = [
    "insufficient_funds",
    "card_expired",
    "fraud_suspected",
    "invalid_card",
    "limit_exceeded",
]

# SYNTHETIC DATA ONLY — All transaction IDs, amounts, and payment details
# are randomly generated for demo purposes. No real financial data is processed.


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
    """Payments Lambda - processes payments with injection support."""
    start = time.time()

    order_id = event.get("order_id", f"order-{uuid.uuid4().hex[:8]}")
    amount = event.get("amount", round(random.uniform(20, 300), 2))
    if isinstance(amount, int | float):
        amount = max(0.01, min(1000000, float(amount)))  # Loose bounds: $0.01 - $1M
    user_id = event.get("user_id", "unknown")
    correlation_id = event.get("correlation_id", f"corr-{uuid.uuid4().hex[:8]}")
    session_id = event.get("session_id", f"sess-{uuid.uuid4().hex[:8]}")

    # Injection parameters
    inject_gateway_fail = event.get("inject_gateway_fail", None)

    gateway = random.choice(GATEWAYS)
    payment_method = random.choice(PAYMENT_METHODS)

    log_structured(
        "INFO",
        "payments",
        "payment_request_received",
        correlation_id,
        message=f"Payment request received for order {order_id}: ${amount} via {gateway}/{payment_method}",
        user_id=user_id,
        order_id=order_id,
        amount=amount,
        gateway=gateway,
        payment_method=payment_method,
        session_id=session_id,
    )

    # Normal processing latency
    time.sleep(random.uniform(0.1, 0.4))

    # Check for gateway-specific failure injection
    if inject_gateway_fail and gateway == inject_gateway_fail:
        # Simulate gateway timeout — 5s delay before failure
        time.sleep(5)
        latency = int((time.time() - start) * 1000)
        log_structured(
            "ERROR",
            "payments",
            "payment_failed",
            correlation_id,
            message=f"Payment failed for order {order_id}: {gateway} gateway timeout after {latency}ms",
            user_id=user_id,
            order_id=order_id,
            amount=amount,
            gateway=gateway,
            payment_method=payment_method,
            status="failed",
            decline_reason="gateway_timeout",
            latency_ms=latency,
            session_id=session_id,
        )

        emit_emf_metric(
            "payments",
            "Latency",
            latency,
            "Milliseconds",
            dimensions={"Action": "process_payment"},
            correlation_id=correlation_id,
            gateway=gateway,
        )
        emit_emf_metric(
            "payments",
            "FailureCount",
            1,
            "Count",
            dimensions={"Action": "process_payment"},
            gateway=gateway,
        )

        return {
            "status": "failed",
            "error": "gateway_timeout",
            "gateway": gateway,
            "correlation_id": correlation_id,
            "session_id": session_id,
        }

    # Random decline — 5% baseline user/card issues (WARN level)
    if random.random() < 0.05:
        reason = random.choice(DECLINE_REASONS)
        latency = int((time.time() - start) * 1000)

        log_structured(
            "WARN",
            "payments",
            "payment_declined",
            correlation_id,
            message=f"Payment declined for order {order_id}: {reason} (${amount} via {gateway})",
            user_id=user_id,
            order_id=order_id,
            amount=amount,
            gateway=gateway,
            payment_method=payment_method,
            status="declined",
            decline_reason=reason,
            latency_ms=latency,
            session_id=session_id,
        )

        emit_emf_metric(
            "payments",
            "Latency",
            latency,
            "Milliseconds",
            dimensions={"Action": "process_payment"},
            correlation_id=correlation_id,
            gateway=gateway,
        )
        emit_emf_metric(
            "payments",
            "DeclinedCount",
            1,
            "Count",
            dimensions={"Action": "process_payment"},
            gateway=gateway,
        )
        emit_emf_metric(
            "payments",
            "DeclinedAmount",
            amount,
            "None",
            dimensions={"Action": "process_payment"},
            gateway=gateway,
        )

        return {
            "status": "declined",
            "error": reason,
            "gateway": gateway,
            "correlation_id": correlation_id,
            "session_id": session_id,
        }

    # Success
    transaction_id = f"txn-{uuid.uuid4().hex[:12]}"
    latency = int((time.time() - start) * 1000)

    log_structured(
        "INFO",
        "payments",
        "payment_processed",
        correlation_id,
        message=f"Payment processed successfully for order {order_id}: ${amount} via {gateway}/{payment_method}",
        user_id=user_id,
        order_id=order_id,
        amount=amount,
        gateway=gateway,
        payment_method=payment_method,
        transaction_id=transaction_id,
        status="completed",
        latency_ms=latency,
        session_id=session_id,
    )

    emit_emf_metric(
        "payments",
        "Latency",
        latency,
        "Milliseconds",
        dimensions={"Action": "process_payment"},
        correlation_id=correlation_id,
        gateway=gateway,
    )
    emit_emf_metric(
        "payments",
        "SuccessCount",
        1,
        "Count",
        dimensions={"Action": "process_payment"},
        gateway=gateway,
    )
    emit_emf_metric(
        "payments",
        "ProcessedAmount",
        amount,
        "None",
        dimensions={"Action": "process_payment"},
        gateway=gateway,
    )

    emit_emf_metric(
        "payments",
        "PaymentVelocity",
        1,
        "Count",
        dimensions={"Action": "process_payment"},
        user_id=user_id,
    )

    return {
        "status": "completed",
        "transaction_id": transaction_id,
        "order_id": order_id,
        "amount": amount,
        "gateway": gateway,
        "payment_method": payment_method,
        "correlation_id": correlation_id,
        "session_id": session_id,
    }
