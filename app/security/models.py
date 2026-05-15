"""Shared type definitions and canonical scenario for the SecurityOps simulation.

This module is the single source of truth for all domain types — enums,
dataclasses, and the scenario definition used by the orchestrator, scenario
loader, and individual executors.
"""

from dataclasses import dataclass
from enum import StrEnum
from typing import Any

# ---------------------------------------------------------------------------
# Enums
# ---------------------------------------------------------------------------


class Severity(StrEnum):
    LOW = "LOW"
    HIGH = "HIGH"


_PHASE_META = {
    "baseline": {
        "description": "Normal operations — establishing baseline traffic patterns",
        "severity": Severity.LOW,
    },
    "reconnaissance": {
        "description": "Attacker recon — wide port scanning and security enumeration",
        "severity": Severity.HIGH,
    },
    "escalation": {
        "description": "Privilege escalation — IAM user creation and policy attachment",
        "severity": Severity.HIGH,
    },
    "cleanup": {
        "description": "Anti-forensics — deleting logs and disabling CloudTrail",
        "severity": Severity.HIGH,
    },
}


class Phase(StrEnum):
    BASELINE = "baseline"
    RECONNAISSANCE = "reconnaissance"
    ESCALATION = "escalation"
    CLEANUP = "cleanup"

    @property
    def description(self) -> str:
        return _PHASE_META[self.value]["description"]

    @property
    def severity(self) -> Severity:
        return _PHASE_META[self.value]["severity"]


class ExecutorType(StrEnum):
    NETWORK_SCANNER = "network_scanner"
    API_CALLER = "api_caller"


class ScanType(StrEnum):
    NORMAL = "normal"
    PORT_SCAN = "port_scan"


# ---------------------------------------------------------------------------
# Dataclasses
# ---------------------------------------------------------------------------


@dataclass
class ExecutorConfig:
    type: ExecutorType
    regions: list[str]
    params: dict[str, Any]
    actor_id: str


@dataclass
class PhaseConfig:
    phase: Phase
    executors: list[ExecutorConfig]


# ---------------------------------------------------------------------------
# Shared defaults
# ---------------------------------------------------------------------------

# Specific ports targeted during baseline HTTP GET scans
BASELINE_PORTS = [80, 8443]
# Request paths per baseline port (simulates realistic application traffic)
BASELINE_PATHS = {
    80: "/api/v1/products/",
    8443: "/internal/health/",
}
# Contiguous port range scanned during reconnaissance
RECON_PORT_RANGE = [1, 1024]

# Connection counts per scan type
BASELINE_CONNECTIONS = 5
RECON_CONNECTIONS = 100

# ---------------------------------------------------------------------------
# Environment key mapping
# ---------------------------------------------------------------------------

EXECUTOR_ENV_KEYS = {
    ExecutorType.NETWORK_SCANNER: "NETWORK_SCANNER_ARN",
    ExecutorType.API_CALLER: "API_CALLER_ARN",
}


# ---------------------------------------------------------------------------
# Canonical scenario builder
# ---------------------------------------------------------------------------


def build_scenario(region: str) -> list[PhaseConfig]:
    """Return the canonical scenario definition, ordered by phase sequence."""
    phases = [
        PhaseConfig(
            phase=Phase.BASELINE,
            executors=[
                ExecutorConfig(
                    ExecutorType.NETWORK_SCANNER,
                    [region],
                    {
                        "scan_type": "normal",
                        "ports": BASELINE_PORTS,
                        "connections": BASELINE_CONNECTIONS,
                    },
                    "routine-ops",
                ),
                ExecutorConfig(
                    ExecutorType.API_CALLER,
                    [region],
                    {"actions": ["DescribeInstances", "ListBuckets"]},
                    "routine-ops",
                ),
            ],
        ),
        PhaseConfig(
            phase=Phase.RECONNAISSANCE,
            executors=[
                ExecutorConfig(
                    ExecutorType.NETWORK_SCANNER,
                    [region],
                    {
                        "scan_type": "port_scan",
                        "port_range": RECON_PORT_RANGE,
                        "connections": RECON_CONNECTIONS,
                    },
                    "attacker-recon-01",
                ),
                ExecutorConfig(
                    ExecutorType.API_CALLER,
                    [region],
                    {"actions": ["DescribeSecurityGroups", "GetBucketAcl"]},
                    "attacker-recon-01",
                ),
            ],
        ),
        PhaseConfig(
            phase=Phase.ESCALATION,
            executors=[
                ExecutorConfig(
                    ExecutorType.API_CALLER,
                    [region],
                    {
                        "actions": [
                            "CreateUser",
                            "AttachUserPolicy",
                            "CreateSecurityGroup",
                            "AuthorizeSecurityGroupIngress",
                        ]
                    },
                    "attacker-escalation-01",
                ),
            ],
        ),
        PhaseConfig(
            phase=Phase.CLEANUP,
            executors=[
                ExecutorConfig(
                    ExecutorType.API_CALLER,
                    [region],
                    {"actions": ["DeleteLogGroup", "StopLogging", "DeleteTrail"]},
                    "attacker-cleanup-01",
                ),
            ],
        ),
    ]
    return phases
