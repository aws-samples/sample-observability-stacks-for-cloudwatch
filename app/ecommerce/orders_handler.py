import json
import random
import time
import uuid
from datetime import UTC, datetime
from typing import Any

SAMPLE_ITEMS = [
    {"sku": "ITEM-001", "name": "Wireless Mouse", "price": 29.99},
    {"sku": "ITEM-002", "name": "USB Keyboard", "price": 49.99},
    {"sku": "ITEM-003", "name": "Monitor Stand", "price": 79.99},
    {"sku": "ITEM-004", "name": "Webcam HD", "price": 89.99},
    {"sku": "ITEM-005", "name": "Headphones", "price": 149.99},
    {"sku": "ITEM-006", "name": "USB Hub", "price": 34.99},
    {"sku": "ITEM-007", "name": "Desk Lamp", "price": 45.99},
]

# SYNTHETIC DATA ONLY — All order IDs, items, and user references
# are randomly generated for demo purposes. No real order data is processed.


def log_structured(
    level: str,
    service: str,
    action: str,
    correlation_id: str,
    message: str = "",
    **kwargs: Any,
) -> None:
    """Generate structured JSON log entry."""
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
    """Emit CloudWatch EMF (Embedded Metric Format) log."""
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
    """Orders Lambda - simulates order processing service."""
    start = time.time()

    user_id = event.get("user_id", "unknown")
    auth_token = event.get("auth_token", "")
    correlation_id = event.get("correlation_id", f"corr-{uuid.uuid4().hex[:8]}")
    session_id = event.get("session_id", f"sess-{uuid.uuid4().hex[:8]}")
    seller_id = event.get("seller_id") or f"seller-{random.randint(100, 999)}"

    log_structured(
        "INFO",
        "orders",
        "order_request_received",
        correlation_id,
        message=f"Order request received from user {user_id}",
        user_id=user_id,
        session_id=session_id,
    )

    if not auth_token or not auth_token.startswith("jwt-"):
        latency = int((time.time() - start) * 1000)
        log_structured(
            "ERROR",
            "orders",
            "invalid_token",
            correlation_id,
            message=f"Order rejected for user {user_id}: invalid or missing auth token",
            user_id=user_id,
            latency_ms=latency,
            session_id=session_id,
        )

        emit_emf_metric(
            "orders",
            "Latency",
            latency,
            "Milliseconds",
            dimensions={"Action": "create_order"},
            correlation_id=correlation_id,
        )
        emit_emf_metric(
            "orders",
            "ErrorCount",
            1,
            "Count",
            dimensions={"Action": "create_order"},
            correlation_id=correlation_id,
        )
        return {
            "status": "error",
            "error": "invalid_auth_token",
            "correlation_id": correlation_id,
            "session_id": session_id,
        }

    # Variable processing time (80-250ms)
    time.sleep(random.uniform(0.08, 0.25))

    # 3% order failure rate
    if random.random() < 0.03:
        reason = random.choice(["out_of_stock", "inventory_error", "cart_expired"])
        latency = int((time.time() - start) * 1000)
        log_structured(
            "WARN",
            "orders",
            "order_failed",
            correlation_id,
            message=f"Order failed for user {user_id}: {reason}",
            user_id=user_id,
            reason=reason,
            latency_ms=latency,
            session_id=session_id,
        )

        emit_emf_metric(
            "orders",
            "Latency",
            latency,
            "Milliseconds",
            dimensions={"Action": "create_order"},
            correlation_id=correlation_id,
        )
        emit_emf_metric(
            "orders",
            "FailureCount",
            1,
            "Count",
            dimensions={"Action": "create_order"},
            correlation_id=correlation_id,
        )
        return {
            "status": "failed",
            "error": reason,
            "correlation_id": correlation_id,
            "session_id": session_id,
        }

    # Generate order
    order_id = f"order-{uuid.uuid4().hex[:8]}"
    num_items = random.randint(1, 4)
    items = []

    for _ in range(num_items):
        item = random.choice(SAMPLE_ITEMS).copy()
        item["qty"] = random.randint(1, 3)
        items.append(item)

    total = round(sum(item["price"] * item["qty"] for item in items), 2)
    latency = int((time.time() - start) * 1000)

    log_structured(
        "INFO",
        "orders",
        "order_created",
        correlation_id,
        message=f"Order {order_id} created for user {user_id} with {len(items)} items totaling ${total}",
        user_id=user_id,
        order_id=order_id,
        item_count=len(items),
        total=total,
        amount=total,
        seller_id=seller_id,
        latency_ms=latency,
        session_id=session_id,
    )

    emit_emf_metric(
        "orders",
        "Latency",
        latency,
        "Milliseconds",
        dimensions={"Action": "create_order"},
        correlation_id=correlation_id,
    )
    emit_emf_metric(
        "orders",
        "OrderCount",
        1,
        "Count",
        dimensions={"Action": "create_order"},
        correlation_id=correlation_id,
    )
    emit_emf_metric(
        "orders",
        "OrderValue",
        total,
        "None",
        dimensions={"Action": "create_order"},
        correlation_id=correlation_id,
    )

    return {
        "order_id": order_id,
        "status": "created",
        "user_id": user_id,
        "items": items,
        "total": total,
        "correlation_id": correlation_id,
        "session_id": session_id,
    }
