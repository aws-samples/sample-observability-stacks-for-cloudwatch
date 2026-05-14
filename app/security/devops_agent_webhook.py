import hashlib
import hmac
import json
import os
import uuid
from datetime import UTC, datetime
from typing import Any

import boto3
import urllib3

http = urllib3.PoolManager()
secrets_client = boto3.client("secretsmanager")

WEBHOOK_SECRET_ARN = os.environ.get("WEBHOOK_SECRET_ARN", "")

_cached_credentials = None

HIGH_PRIORITY_PATTERNS = ["Composite", "PortScan", "IamEscalation"]
LOW_PRIORITY_PATTERNS = ["Anomaly", "BaselineGap"]


def get_cached_credentials() -> dict[str, Any]:
    """Read webhook credentials from Secrets Manager with module-level caching."""
    global _cached_credentials
    if _cached_credentials is not None:
        return _cached_credentials

    if not WEBHOOK_SECRET_ARN:
        raise ValueError("WEBHOOK_SECRET_ARN environment variable not set")

    response = secrets_client.get_secret_value(SecretId=WEBHOOK_SECRET_ARN)
    secret = json.loads(response["SecretString"])
    _cached_credentials = secret
    return secret


def derive_priority(alarm_name: str) -> str:
    """Derive investigation priority from alarm name.

    PortScan/IamEscalation/Composite alarms → HIGH
    Static threshold alarms → MEDIUM
    Anomaly/BaselineGap alarms → LOW
    """
    if any(pattern in alarm_name for pattern in HIGH_PRIORITY_PATTERNS):
        return "HIGH"
    if any(pattern in alarm_name for pattern in LOW_PRIORITY_PATTERNS):
        return "LOW"
    return "MEDIUM"


def extract_service(alarm_name: str) -> str:
    """Extract service name from alarm name pattern SecurityOps-{Detail}."""
    parts = alarm_name.split("-")
    if len(parts) >= 2:
        return parts[1].lower()
    return "unknown"


def build_webhook_payload(detail: dict[str, Any], event: dict[str, Any]) -> dict[str, Any]:
    """Construct the DevOps Agent webhook payload from a CloudWatch Alarm event."""
    alarm_name = detail["alarmName"]
    state = detail.get("state", {})
    configuration = detail.get("configuration", {})

    return {
        "eventType": "incident",
        "incidentId": str(uuid.uuid4()),
        "action": "created",
        "priority": derive_priority(alarm_name),
        "title": f"CloudWatch Alarm: {alarm_name}",
        "description": build_description(alarm_name, state, configuration, event),
        "timestamp": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "service": extract_service(alarm_name),
        "data": {
            "metadata": {
                "alarmName": alarm_name,
                "alarmArn": event.get("resources", [""])[0]
                if event.get("resources")
                else "",
                "region": event.get("region", ""),
                "accountId": event.get("account", ""),
                "newState": state.get("value", ""),
                "stateReason": state.get("reason", ""),
                "previousState": detail.get("previousState", {}).get("value", ""),
                "alarmDescription": configuration.get("description", ""),
            }
        },
    }


def build_description(
    alarm_name: str,
    state: dict[str, Any],
    configuration: dict[str, Any],
    event: dict[str, Any],
) -> str:
    """Build a human-readable description for the investigation."""
    lines = [
        f"CloudWatch Alarm: {alarm_name}",
        f"AWS Account: {event.get('account', '')}",
        f"Region: {event.get('region', '')}",
        f"State: {state.get('value', '')}",
        f"Reason: {state.get('reason', '')}",
    ]

    description = configuration.get("description", "")
    if description:
        lines.append(f"Description: {description}")

    metrics = configuration.get("metrics", [])
    if metrics:
        metric = metrics[0].get("metricStat", {}).get("metric", {})
        metric_name = metric.get("name", "")
        namespace = metric.get("namespace", "")
        if metric_name and namespace:
            lines.append(f"Metric: {namespace}/{metric_name}")
        dimensions = metric.get("dimensions", {})
        if dimensions:
            lines.append(f"Dimensions: {json.dumps(dimensions)}")

    return "\n".join(lines)


def sign_payload(secret: str, timestamp: str, payload_json: str) -> str:
    """Generate HMAC-SHA256 signature for the webhook payload."""
    import base64

    message = f"{timestamp}:{payload_json}"
    signature = hmac.new(
        key=secret.encode("utf-8"),
        msg=message.encode("utf-8"),
        digestmod=hashlib.sha256,
    ).digest()
    return base64.b64encode(signature).decode("utf-8")


def handler(event: dict, context: Any) -> dict[str, Any]:
    """EventBridge target handler for CloudWatch Alarm State Change events."""
    print(
        json.dumps(
            {
                "action": "event_received",
                "detail_type": event.get("detail-type", ""),
                "alarm_name": event.get("detail", {}).get("alarmName", ""),
                "state": event.get("detail", {}).get("state", {}).get("value", ""),
            }
        )
    )

    detail = event.get("detail", {})
    alarm_name = detail.get("alarmName", "")
    new_state = detail.get("state", {}).get("value", "")

    if new_state != "ALARM":
        print(
            json.dumps(
                {
                    "action": "skipped",
                    "alarm_name": alarm_name,
                    "reason": f"State is {new_state}, not ALARM",
                }
            )
        )
        return {"statusCode": 200, "body": "Skipped: not ALARM state"}

    try:
        credentials = get_cached_credentials()
        webhook_url = credentials.get("webhookUrl", "")
        webhook_secret = credentials.get("webhookSecret", "")

        if not webhook_url or not webhook_secret:
            print(
                json.dumps(
                    {
                        "action": "error",
                        "alarm_name": alarm_name,
                        "reason": "Webhook URL or secret not configured",
                    }
                )
            )
            return {"statusCode": 500, "body": "Webhook credentials not configured"}

        payload = build_webhook_payload(detail, event)
        payload_json = json.dumps(payload)
        timestamp = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")
        signature = sign_payload(webhook_secret, timestamp, payload_json)

        headers = {
            "Content-Type": "application/json",
            "x-amzn-event-timestamp": timestamp,
            "x-amzn-event-signature": signature,
        }

        response = http.request(
            "POST",
            webhook_url,
            body=payload_json,
            headers=headers,
        )

        status_code = response.status
        print(
            json.dumps(
                {
                    "action": "webhook_sent",
                    "alarm_name": alarm_name,
                    "priority": payload["priority"],
                    "service": payload["service"],
                    "status_code": status_code,
                }
            )
        )

        if status_code in (200, 202):
            return {"statusCode": 200, "body": "Investigation triggered"}
        else:
            print(
                json.dumps(
                    {
                        "action": "webhook_failed",
                        "alarm_name": alarm_name,
                        "status_code": status_code,
                        "response": response.data.decode("utf-8")[:500],
                    }
                )
            )
            return {"statusCode": 500, "body": f"Webhook returned {status_code}"}

    except Exception as e:
        print(
            json.dumps(
                {
                    "action": "error",
                    "alarm_name": alarm_name,
                    "error": str(e),
                }
            )
        )
        raise
