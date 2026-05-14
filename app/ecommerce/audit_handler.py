import json
import random
import time
import uuid
from datetime import UTC, datetime
from typing import Any

# SYNTHETIC DATA ONLY — All PII, tokens, IPs, and addresses in this handler
# are randomly generated for demo purposes. No real user data is logged.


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


def generate_audit_log(
    correlation_id: str,
    event_type: str,
    **kwargs: Any,
) -> dict[str, Any]:
    """Generate an audit log entry with detailed information."""

    # Simulate detailed request/response bodies
    request_headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer jwt-{uuid.uuid4().hex}",
        "X-Request-ID": str(uuid.uuid4()),
        "X-Forwarded-For": f"{random.randint(1, 255)}.{random.randint(1, 255)}.{random.randint(1, 255)}.{random.randint(1, 255)}",
    }

    request_headers.update(
        {
            "User-Agent": random.choice(
                [
                    "DemoAgent/1.0 (Desktop; x64)",
                    "DemoAgent/1.0 (Desktop; arm64)",
                    "DemoAgent/1.0 (Mobile; arm64)",
                    "DemoClient/2.0 (API; CLI)",
                    "DemoSDK/3.0 (Service; Internal)",
                ]
            ),
            "Accept": "application/json",
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "gzip, deflate, br",
            "Connection": "keep-alive",
            "Cache-Control": "no-cache",
            "X-Amz-Date": datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ"),
            "X-Amz-Security-Token": f"FwoGZXIvYXdzE...{uuid.uuid4().hex[:50]}...",
        }
    )

    # Simulate detailed request body based on event type
    request_bodies = {
        "auth_attempt": {
            "username": f"user_{uuid.uuid4().hex[:8]}@example.com",
            "auth_method": random.choice(["password", "mfa", "sso", "api_key"]),
            "mfa_type": random.choice(["totp", "sms", "email", None]),
            "client_id": f"client_{uuid.uuid4().hex[:12]}",
            "scope": ["read", "write", "admin"] if random.random() > 0.7 else ["read"],
            "grant_type": "authorization_code",
            "redirect_uri": "https://app.example.com/callback",
        },
        "order_created": {
            "items": [
                {
                    "sku": f"SKU-{uuid.uuid4().hex[:8].upper()}",
                    "name": random.choice(
                        ["Laptop", "Monitor", "Keyboard", "Mouse", "Headphones"]
                    ),
                    "quantity": random.randint(1, 5),
                    "unit_price": round(random.uniform(10, 500), 2),
                    "tax_rate": 0.08,
                    "discount_code": f"SAVE{random.randint(10, 50)}"
                    if random.random() > 0.7
                    else None,
                }
                for _ in range(random.randint(1, 5))
            ],
            "shipping_address": {
                "street": f"{random.randint(100, 9999)} Main Street",
                "city": random.choice(
                    ["Seattle", "New York", "San Francisco", "Austin", "Denver"]
                ),
                "state": random.choice(["WA", "NY", "CA", "TX", "CO"]),
                "zip": f"{random.randint(10000, 99999)}",
                "country": "US",
            },
        },
        "payment_processed": {
            "transaction_id": f"txn_{uuid.uuid4().hex}",
            "payment_gateway": random.choice(
                ["gateway_alpha", "gateway_beta", "gateway_gamma"]
            ),
            "processor_response": {
                "code": "00"
                if random.random() > 0.1
                else random.choice(["05", "14", "51"]),
                "message": "Approved" if random.random() > 0.1 else "Declined",
                "auth_code": f"{random.randint(100000, 999999)}",
                "avs_result": random.choice(["Y", "N", "A", "Z"]),
                "cvv_result": random.choice(["M", "N", "P"]),
            },
            "risk_assessment": {
                "score": random.randint(0, 100),
                "level": random.choice(["low", "medium", "high"]),
                "factors": random.sample(
                    ["velocity", "geolocation", "device", "behavior", "amount"],
                    k=random.randint(1, 3),
                ),
            },
            "currency": "USD",
            "exchange_rate": 1.0
            if random.random() > 0.3
            else round(random.uniform(0.8, 1.5), 4),
        },
        "data_access": {
            "resource_type": random.choice(
                ["customer_record", "order_history", "payment_info", "analytics_report"]
            ),
            "resource_id": f"res_{uuid.uuid4().hex[:12]}",
            "access_type": random.choice(["read", "write", "delete", "export"]),
            "fields_accessed": random.sample(
                [
                    "name",
                    "email",
                    "phone",
                    "address",
                    "ssn",
                    "credit_card",
                    "order_history",
                    "preferences",
                ],
                k=random.randint(2, 5),
            ),
            "data_classification": random.choice(
                ["public", "internal", "confidential", "restricted"]
            ),
            "retention_policy": f"{random.randint(30, 365)} days",
            "encryption_status": "encrypted_at_rest",
        },
    }

    request_body = request_bodies.get(event_type, request_bodies["data_access"])

    # Build the audit log
    audit_entry = {
        "timestamp": datetime.now(UTC).isoformat(),
        "level": "INFO",
        "service": "audit",
        "correlation_id": correlation_id,
        "event_type": event_type,
        "event_id": str(uuid.uuid4()),
        "event_version": "1.0",
        # Actor information
        "actor": {
            "user_id": kwargs.get("user_id", f"user-{uuid.uuid4().hex[:6]}"),
            "session_id": f"sess_{uuid.uuid4().hex}",
            "ip_address": f"{random.randint(1, 255)}.{random.randint(1, 255)}.{random.randint(1, 255)}.{random.randint(1, 255)}",
            "user_agent": request_headers["User-Agent"],
            "device_fingerprint": uuid.uuid4().hex,
            "geo_location": {
                "country": random.choice(["US", "CA", "UK", "DE", "JP"]),
                "region": random.choice(["WA", "CA", "NY", "TX", "ON"]),
                "city": random.choice(
                    ["Seattle", "Vancouver", "London", "Berlin", "Tokyo"]
                ),
                "latitude": round(random.uniform(-90, 90), 6),
                "longitude": round(random.uniform(-180, 180), 6),
            },
            "roles": random.sample(
                ["user", "admin", "support", "analyst", "developer"],
                k=random.randint(1, 3),
            ),
        },
        # Request details
        "request": {
            "method": random.choice(["GET", "POST", "PUT", "DELETE"]),
            "path": f"/api/v1/{event_type.replace('_', '/')}",
            "query_params": {"page": "1", "limit": "50"}
            if random.random() > 0.5
            else {},
            "headers": request_headers,
            "body": request_body,
            "body_size_bytes": random.randint(500, 5000),
        },
        # Response details
        "response": {
            "status_code": random.choice([200, 201, 200, 200, 400, 401, 403, 500]),
            "headers": {
                "Content-Type": "application/json",
                "X-Request-ID": request_headers["X-Request-ID"],
                "X-Response-Time": f"{random.randint(50, 500)}ms",
            },
            "body_size_bytes": random.randint(200, 10000),
        },
        # Timing information
        "timing": {
            "request_received": datetime.now(UTC).isoformat(),
            "processing_started": datetime.now(UTC).isoformat(),
            "processing_completed": datetime.now(UTC).isoformat(),
            "response_sent": datetime.now(UTC).isoformat(),
            "total_duration_ms": random.randint(50, 500),
            "db_query_time_ms": random.randint(10, 100),
            "external_api_time_ms": random.randint(20, 200)
            if random.random() > 0.5
            else 0,
        },
        # Compliance and security
        "compliance": {
            "gdpr_relevant": random.choice([True, False]),
            "pci_relevant": event_type == "payment_processed",
            "hipaa_relevant": False,
            "data_residency": random.choice(
                ["us-west-2", "eu-west-1", "ap-northeast-1"]
            ),
            "audit_required": True,
            "retention_days": random.choice([90, 180, 365, 730]),
        },
        # Additional context
        "context": {
            "environment": random.choice(["production", "staging"]),
            "service_version": f"v{random.randint(1, 5)}.{random.randint(0, 9)}.{random.randint(0, 99)}",
            "deployment_id": f"deploy_{uuid.uuid4().hex[:8]}",
            "trace_id": f"trace_{uuid.uuid4().hex}",
            "span_id": f"span_{uuid.uuid4().hex[:16]}",
            "parent_span_id": f"span_{uuid.uuid4().hex[:16]}"
            if random.random() > 0.3
            else None,
        },
        **kwargs,
    }

    print(json.dumps(audit_entry))
    return audit_entry


def handler(event: dict, context: Any) -> dict[str, Any]:
    """Audit Lambda - generates audit logs for compliance."""
    start = time.time()

    correlation_id = event.get("correlation_id", f"corr-{uuid.uuid4().hex[:8]}")
    user_id = event.get("user_id", f"user-{uuid.uuid4().hex[:6]}")
    event_type = event.get("event_type", "data_access")
    order_id = event.get("order_id")
    transaction_id = event.get("transaction_id")
    amount = event.get("amount")

    log_structured(
        "INFO",
        "audit",
        "audit_request_received",
        correlation_id,
        message=f"Audit log request received for event type '{event_type}' from user {user_id}",
        user_id=user_id,
        event_type=event_type,
    )

    time.sleep(random.uniform(0.2, 0.6))

    # Generate audit log
    audit_log = generate_audit_log(
        correlation_id=correlation_id,
        event_type=event_type,
        user_id=user_id,
        order_id=order_id,
        transaction_id=transaction_id,
        amount=amount,
    )

    latency = int((time.time() - start) * 1000)
    log_size = len(json.dumps(audit_log))

    log_structured(
        "INFO",
        "audit",
        "audit_log_generated",
        correlation_id,
        message=f"Audit log generated for '{event_type}': {log_size} bytes written",
        user_id=user_id,
        event_type=event_type,
        log_size_bytes=log_size,
        latency_ms=latency,
    )

    # Emit EMF metrics
    emit_emf_metric(
        "audit",
        "Latency",
        latency,
        "Milliseconds",
        dimensions={"Action": "generate_audit_log", "EventType": event_type},
        correlation_id=correlation_id,
    )
    emit_emf_metric(
        "audit",
        "LogSize",
        log_size,
        "Bytes",
        dimensions={"Action": "generate_audit_log", "EventType": event_type},
        correlation_id=correlation_id,
    )
    emit_emf_metric(
        "audit",
        "AuditCount",
        1,
        "Count",
        dimensions={"Action": "generate_audit_log", "EventType": event_type},
        correlation_id=correlation_id,
    )

    return {
        "audit_id": audit_log["event_id"],
        "status": "logged",
        "log_size_bytes": log_size,
        "correlation_id": correlation_id,
    }
