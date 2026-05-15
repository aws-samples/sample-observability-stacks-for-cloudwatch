# SecurityOps Sample Application

This sample application simulates a security operations environment to demonstrate how CloudWatch can be used for security monitoring — detecting threats through network and API activity, transforming and storing security data in standardized formats, and alerting on suspicious activity. It deploys a private VPC with an EC2 victim instance and multiple Lambda-based executors that generate network traffic and AWS API calls, captured by VPC Flow Logs and CloudTrail. Along with a continuous baseline of normal traffic, simulated attack-based scenarios can be triggered on-demand through the CLI. See [CloudWatch Features Demonstrated](#cloudwatch-features-demonstrated) for the full list of features covered.

## CloudWatch Features Demonstrated

- **VPC Flow Logs** — capture network traffic metadata for all traffic within the VPC. This stack uses an extended 21-field format including TCP flags, flow direction, and instance metadata
- **Telemetry Pipelines** — transform log data from one format to another in real time. This stack uses 2 pipelines to transform CloudTrail and VPC Flow Logs into OCSF v1.5 (Open Cybersecurity Schema Framework) format
- **S3 Table Integration** — export CloudWatch log data to S3 Tables for long-term analytical querying. This stack exports OCSF-transformed CloudTrail and VPC Flow Log data
- **Network Synthetic Monitor** — continuously probe network endpoints to detect availability issues. This stack monitors the victim EC2 instance on port 80 via TCP probe
- **Metric Filter Alarms** — extract metrics from log events using pattern matching, then alarm on those metrics. 7 metric filters drive 6 alarms (port scan, IAM escalation, cleanup attempts, orchestrator errors, VPC rejects, baseline gap)
- **Logs Insights** — query and analyze log data. 14 pre-built saved queries are included (7 for VPC Flow Logs, 7 for CloudTrail)
- **Dashboard** — a pre-built CloudWatch dashboard with alarm status, VPC flow analysis, CloudTrail activity, and infrastructure widgets
- **Field Index Policies** — FACET indexes on VPC flow logs, CloudTrail, scanner, and API caller log groups for accelerated query performance
- **CloudTrail** — a governance and auditing service that records API calls and user activity across AWS infrastructure. This stack enables a trail with CloudWatch Logs integration
- **DevOps Agent** — an Agent Space is provisioned and wired to the account; an EventBridge rule routes `SecurityOps-*` alarm state changes to a webhook forwarder that auto-starts an investigation — providing root cause analysis, mitigation plans, and natural-language chat over your resources

## Architecture

<p align="center">
  <img src="images/securityops-architecture.png" alt="SecurityOps Architecture" width="1000">
</p>

The application is built around three layers:

- **CLI Layer** — a React/Ink terminal application that guides users through deployment, CloudWatch feature exploration with direct AWS Console links, [triggering simulated attack scenarios](#triggering-scenarios) (by sending phase messages to the SQS queue), and tearing down all resources.
- **Simulation Layer** — a private VPC with isolated subnets hosts an EC2 victim instance. The orchestrator Lambda dispatches to a Network Scanner (VPC-attached) and an API Caller Lambda based on the current phase. An SQS FIFO queue drives a continuous baseline loop. See [Simulation & Scenarios](#simulation--scenarios) for details.
- **Observability Layer** — pre-configured [CloudWatch resources](#cloudwatch-features-demonstrated) deployed alongside the simulation: VPC Flow Logs, CloudTrail, telemetry pipelines (OCSF), S3 Table Integration, Network Synthetic Monitor, metric filter alarms, dashboard, and saved queries.

## Infrastructure

- **VPC** — 2 AZs, private isolated subnets only, 0 NAT gateways, no internet egress *from VPC-attached resources* (EC2 victim and Network Scanner Lambda). The API Caller Lambda is intentionally outside the VPC; it reaches AWS API endpoints via AWS-managed Lambda networking, not via the VPC.
- **EC2 Victim** — `t3.micro`, Amazon Linux 2023, IMDSv2 required, no public IP. Runs two lightweight HTTP servers that return static JSON responses:
  - Port 80: Product Catalog API (`/api/v1/products/`)
  - Port 8443: Internal Admin API (`/internal/health/`)
- **Security Groups** — victim accepts inbound only from the scanner Lambda's security group (ports 80/8443) and the first isolated subnet CIDR on port 80 (for Network Synthetic Monitor Probe)

No real services are running on the victim instance — the HTTP servers only return static JSON responses to generate network traffic for VPC Flow Logs.

## Simulation & Scenarios

The simulation is driven by an SQS FIFO queue, where each message contains the configuration for a particular application behavior — defining what kind of traffic and API calls the executors generate. The baseline phase runs continuously, while simulated attack phases are injected on-demand via the CLI and run once before returning to baseline.

1. On deployment, a **Scenario Loader** Custom Resource sends a single baseline phase message to the FIFO queue (`securityops-phase-execution.fifo`).
2. The orchestrator Lambda has an SQS event source mapping with **batch size 1**.
3. On pickup, the orchestrator queues the next baseline message (with a 15-second delay) **before** executing the current phase.
4. The baseline phase keeps executing repeatedly until an on-demand simulated attack phase is triggered via the CLI.

Baseline starts automatically after deployment — no user action is needed to begin generating telemetry.

### Scenarios

| Phase          | Executors                    | Behavior                                                                                                               |
| -------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Baseline       | Network Scanner + API Caller | HTTP GET to ports 80/8443; `DescribeInstances`, `ListBuckets` — normal traffic patterns                                |
| Reconnaissance | Network Scanner + API Caller | TCP SYN probes to ports 1–1024; `DescribeSecurityGroups`, `GetBucketAcl` — triggers PortScan and VpcFlowRejects alarms |
| Escalation     | API Caller only              | `CreateUser`, `AttachUserPolicy`, `CreateSecurityGroup` — all return Access Denied. Triggers IamEscalation alarm       |
| Cleanup        | API Caller only              | `DeleteLogGroup`, `StopLogging`, `DeleteTrail` — all return Access Denied. Triggers CleanupAttempt alarm               |

### Triggering Scenarios

When a user selects a simulated attack phase from the CLI menu, the CLI sends a message to the SQS queue with the selected phase. The orchestrator consumes this message and dispatches to the appropriate executors:

- **Network Scanner** — in baseline: full TCP handshake + data exchange on ports 80/8443. In reconnaissance: SYN-only probes across ports 1–1024 generating rejected flow entries in VPC Flow Logs.
- **API Caller** — makes AWS API calls that generate CloudTrail events. Escalation and cleanup actions have an **explicit IAM deny policy** on the Lambda role, so they always fail with Access Denied — but the API activity is still captured in CloudTrail logs for analysis.

The injected message carries an `"injected": true` flag, which tells the orchestrator to **skip re-queuing** after execution. Once the simulated attack phase completes, the next baseline message is picked up automatically.

The currently running phase completes before the injected phase begins. It may take a few minutes after injection for the corresponding alarms and dashboard changes to reflect in CloudWatch.

## Safety Controls

- All attack API calls are blocked by an explicit deny policy on the API Caller Lambda role
- No public IPs, no internet egress from VPC-attached resources, no NAT gateways
- The API Caller Lambda runs outside the VPC and only reaches AWS API endpoints (no general internet access). Its IAM role carries an explicit deny on the dangerous escalation/cleanup actions.

## Stack Cleanup

All resources in the stack are configured with `RemovalPolicy.DESTROY` (applied via a CDK Aspect), so CloudFormation deletes them automatically on `cdk destroy`. Additionally, a Custom Resource Lambda (`securityops-stack-cleanup`) runs a controlled shutdown:

1. Purges the SQS FIFO queue and disables event source mappings to stop new invocations
2. Throttles orchestrator, scanner, and API caller Lambdas to concurrency 0, then waits 300 seconds for in-flight executions to drain
3. Deletes all log groups created by the stack (including its own)

As a result, teardown takes longer than a typical `cdk destroy`.

> **Note:** This stack causes **ongoing costs**. Delete the stack after exploration.

> **Disclaimer:** This is a sample application for demonstration purposes only. It is not intended for production use.
