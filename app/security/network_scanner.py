"""
Network Scanner Lambda — generates VPC Flow Logs by performing simulated
network scans against a target EC2 instance (the Victim Instance).

Invoked by the Orchestrator with:
    { "phase": "baseline"|"reconnaissance", "target_ip": str, "port_range": [start, end] }

- baseline: HTTP GET requests to known service ports (80, 8443) to simulate normal application traffic
- reconnaissance: wide port range (≥100 ports) SYN-only probes to simulate attacker port scanning
"""

import json
import os
import socket
import urllib.request
from datetime import UTC, datetime
from typing import Any

from models import BASELINE_PATHS, Phase

REGION = os.environ.get("AWS_REGION", os.environ.get("AWS_DEFAULT_REGION", "us-east-1"))
SERVICE = "network-scanner"
SOCKET_TIMEOUT = 0.5  # seconds per connection attempt
HTTP_TIMEOUT = 2  # seconds for full HTTP request/response


def _now_iso() -> str:
    now = datetime.now(UTC)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def _severity_for_phase(phase: str) -> str:
    try:
        return Phase(phase).severity.value
    except ValueError:
        return "HIGH"


def _log(
    level: str,
    action: str,
    phase: str,
    target_ip: str,
    port_range_str: str,
    extra: dict[str, Any] | None = None,
) -> None:
    """Emit a structured JSON log line to stdout."""
    entry = {
        "timestamp": _now_iso(),
        "level": level,
        "service": SERVICE,
        "action": action,
        "scan_type": phase,
        "target_ip": target_ip,
        "port_range": port_range_str,
        "phase": phase,
        "region": REGION,
        "severity": _severity_for_phase(phase),
    }
    if extra:
        entry.update(extra)
    print(json.dumps(entry))


def _attempt_connection(target_ip: str, port: int) -> bool:
    """Try a TCP connection to target_ip:port. Returns True if accepted."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(SOCKET_TIMEOUT)
        s.connect((target_ip, port))
        s.close()
        return True
    except (TimeoutError, ConnectionRefusedError, OSError):
        return False


def _http_get(target_ip: str, port: int) -> tuple[bool, int]:
    """Send an HTTP GET request to target_ip:port and read the response.

    Returns (True, bytes_received) on success, (False, 0) on failure.
    This generates a full TCP handshake + data exchange in VPC flow logs,
    making baseline traffic clearly distinguishable from SYN-only recon probes.
    """
    try:
        request_path = BASELINE_PATHS.get(port, "/")
        url = f"http://{target_ip}:{port}{request_path}"
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; internal-monitor/2.7)",
                "Accept": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
            body = resp.read()
            return True, len(body)
    except Exception:
        return False, 0


def handler(event: dict, context: Any) -> dict[str, Any]:
    phase = event.get("phase", "baseline")
    target_ip = event.get("target_ip")
    if not target_ip:
        _log("ERROR", "missing_target_ip", phase, "unknown", "N/A")
        return {"error": "target_ip not provided in event"}

    # Only allow connections to the expected victim instance
    expected_ip = os.environ.get("EXPECTED_VICTIM_IP")
    if expected_ip and target_ip != expected_ip:
        _log("ERROR", "invalid_target_ip", phase, "unknown", target_ip)
        return {"error": f"target_ip {target_ip} does not match expected victim IP"}

    # Baseline — scan specific discrete ports (e.g. 80, 8443)
    if phase == Phase.BASELINE.value:
        ports = event.get("ports", [])
    # Reconnaissance — scan a contiguous port range (e.g. 1-1024)
    elif phase == Phase.RECONNAISSANCE.value:
        port_range = event.get("port_range", [])
        start_port, end_port = int(port_range[0]), int(port_range[1])
        ports = list(range(start_port, end_port + 1))
    else:
        ports = event.get("ports", event.get("port_range", []))

    port_range_str = f"{ports[0]}-{ports[-1]}" if len(ports) > 1 else str(ports[0])

    _log(
        "INFO",
        "scan_started",
        phase,
        target_ip,
        port_range_str,
        {
            "ports_to_scan": len(ports),
        },
    )

    connections_attempted = 0
    connections_accepted = 0
    total_bytes_received = 0

    for port in ports:
        connections_attempted += 1

        if phase == Phase.BASELINE.value:
            # Full HTTP GET — generates multi-packet TCP flow with data exchange
            accepted, bytes_received = _http_get(target_ip, port)
            total_bytes_received += bytes_received
        else:
            # Recon — SYN-only probe, no data exchange
            accepted = _attempt_connection(target_ip, port)
            bytes_received = 0

        if accepted:
            connections_accepted += 1

        _log(
            "INFO",
            "port_scan",
            phase,
            target_ip,
            port_range_str,
            {
                "port": port,
                "connection_accepted": accepted,
                "connections_attempted": connections_attempted,
                "bytes_received": bytes_received,
            },
        )

    # Summary log
    _log(
        "INFO",
        "scan_completed",
        phase,
        target_ip,
        port_range_str,
        {
            "ports_scanned": len(ports),
            "connections_attempted": connections_attempted,
            "connections_accepted": connections_accepted,
            "total_bytes_received": total_bytes_received,
        },
    )

    return {
        "scan_type": phase,
        "ports_scanned": len(ports),
        "connections_attempted": connections_attempted,
        "connections_accepted": connections_accepted,
        "total_bytes_received": total_bytes_received,
    }
