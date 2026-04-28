# Ecommerce Marketplace Sample Application

This sample application simulates an e-commerce marketplace with multiple microservices — search, authentication, orders, payments, and audit. It continuously runs user checkout flows that simulate user interactions and generate telemetry across services during normal operations and failure scenarios, to demonstrate how CloudWatch can be used to monitor service health, detect and alert on issues, troubleshoot failures across services, and maintain cost-effective compliance audit trails. See [CloudWatch Features Demonstrated](#cloudwatch-features-demonstrated) for the full list of features covered.

## CloudWatch Features Demonstrated

- **Embedded Metric Format (EMF)** — publish custom CloudWatch metrics directly from structured log events.
- **Logs Field Index Policies** — create FACET indexes on log fields to speed up Logs Insights queries
- **Logs Infrequent Access** — a lower-cost log storage class for logs that need long-term retention but are rarely queried (used here for 7-year compliance audit logs)
- **Logs Insights** — query and analyze log data using three supported languages (CWLI, PPL, and SQL). 39 pre-built saved queries are included
- **Alarms** — monitor metrics and trigger actions when thresholds are breached. This stack uses 6 static threshold, 2 composite (combining multiple alarms), and 2 anomaly detection alarms
- **Contributor Insights** — identify the top contributors to operational issues (e.g., which users, services, or gateways are generating the most errors). 8 rules are pre-configured
- **Dashboard** — a pre-built CloudWatch dashboard with widgets covering business metrics, service health, infrastructure, and alarm status
- **CloudTrail** — a governance and auditing service that records API calls and user activity across AWS infrastructure. This stack enables a trail with CloudTrail Insights to automatically detect unusual API call rates and error rates
- **SNS Notifications** — email alerts when alarms fire, configured through the CLI's alarm notification setup

## Architecture

<p align="center">
  <img src="images/ecommerce-architecture.png" alt="Ecommerce Architecture" width="800">
</p>

The application is built around three layers:

- **CLI Layer** — a React/Ink terminal application that guides users through deployment, CloudWatch feature exploration with direct AWS Console links, [triggering simulation scenarios](#triggering-scenarios) (by sending phase messages to the SQS queue), setting up [alarm email notifications](#alarm-notifications), and tearing down all resources. Deployment state (region, deployed stacks, visited features) is persisted to a local JSON file (`.cwl_sample_stacks_state`).
- **Simulation Layer** — an SQS FIFO queue drives a continuous baseline loop. The Users Lambda (orchestrator) consumes a phase message (which contains the phase type, duration, and any fault injection parameters that control the behavior of downstream services), executes the [checkout flow](#checkout-flow) by invoking downstream service Lambdas, then re-queues the next phase message — creating a self-sustaining cycle that keeps generating telemetry without user intervention. See [Simulation & Scenarios](#simulation--scenarios) for details. Recursive invocation is explicitly allowed via `putFunctionRecursionConfig`.
- **Observability Layer** — pre-configured [CloudWatch resources](#cloudwatch-features-demonstrated) deployed alongside the simulation: log groups with field index policies, a dashboard with business/service/infrastructure widgets, static/composite/anomaly detection alarms, Contributor Insights rules, saved Logs Insights queries (CWLI, PPL, SQL), and a CloudTrail trail with Insights enabled.

## Checkout Flow

A simulated user checkout represents a single end-to-end e-commerce user journey — a user searching for products, authenticating, placing an order, making a payment, and generating an audit trail. Each service in the flow emits structured JSON logs with Embedded Metric Format (EMF).

The `ecommerce-users` Lambda acts as the orchestrator. It invokes each downstream service Lambda sequentially via the AWS SDK. This is a lightweight simulation — direct Lambda-to-Lambda calls designed to generate telemetry across multiple log groups.

**Users (orchestrator) → Search → Auth → Orders → Payments → Audit**

- **Search** — non-blocking; queries a product category and returns matching items. Emits search latency, result count, and category distribution metrics. Failure doesn't stop the checkout.
- **Auth** — blocking; validates the user and returns a session token. Emits auth latency, success/failure rates, and blocked count metrics. Failure aborts the checkout.
- **Orders** — blocking; creates an order with items, pricing, and seller assignment. Emits order count, order value, and failure count metrics.
- **Payments** — blocking; processes payment through one of several simulated gateways. Emits payment latency, success/decline/failure counts, and per-gateway breakdown metrics.
- **Audit** — asynchronous fire-and-forget on successful checkout. Generates synthetic compliance-style log entries (mostly random data) to demonstrate Infrequent Access log class with 7-year retention for compliance use cases. Does not emit metrics.

The orchestrator runs this flow in a loop for the full duration of the current phase, with a random sleep interval between checkouts.

No real payments, authentication, or searches are performed — each service only generates telemetry (logs and metrics) simulating these operations.

## Simulation & Scenarios

The simulation runs as a self-perpetuating loop driven by an SQS FIFO queue (`ecommerce-phase-execution.fifo`):

1. On deployment, a **Queue Seeder** Custom Resource sends a single phase 1 message to the FIFO queue.
2. The orchestrator Lambda has an SQS event source mapping with **batch size 1**, ensuring strictly sequential execution.
3. On pickup, the orchestrator queues the **next phase message before executing the current phase** — ensuring the queue never becomes empty, even if execution fails.
4. The baseline phase keeps executing repeatedly until an on-demand phase is triggered via the CLI.

Phase 1 (baseline) starts automatically after deployment — no user action is needed to begin generating telemetry.

### Scenarios

| Phase | Name | Duration | Behavior |
|-------|------|----------|----------|
| 1 | Normal Operations | 25s | Baseline traffic with expected low-rate failures across services |
| 2 | Payment Gateway Failure | 70s | `gateway_alpha` forced timeouts with injected payment latency |
| 3 | Auth Service Degradation | 65s | 70% auth error rate, +2500ms latency |

### Triggering Scenarios

When a user selects **"Start Simulation Phase"** from the CLI menu, they can choose a scenario to run. The CLI sends a message to the SQS queue with the selected phase configuration. The orchestrator consumes this message and passes the parameters to the relevant downstream service, which then produces the corresponding error and latency telemetry.

The injected message carries a `fault_injection: true` flag, which tells the orchestrator to **skip re-queuing** after execution. Once the injected phase completes, the next baseline message is picked up automatically and normal operations resume.

The currently running phase completes before the injected phase begins. It may take a few minutes after injection for the corresponding alarms and dashboard changes to reflect in CloudWatch.

### Alarm Notifications

The stack creates an SNS topic (`ecommerce-alarm-notifications`) for email alerts. Through the CLI, users can subscribe with an email address — the CLI attaches the topic to the `Auth-Error-Spike` and `Auth-Latency` alarms using AWS CLI commands. Once the subscription is confirmed via email, users receive notifications when these alarms fire. The CLI also offers to auto-inject Phase 3 to demonstrate this end-to-end.

The SNS topic and alarm attachments are cleaned up automatically on stack deletion.

## Stack Cleanup

All resources in the stack are configured with `RemovalPolicy.DESTROY`, so CloudFormation deletes them automatically on `cdk destroy`. Additionally, three Custom Resource Lambdas (`ecommerce-queue-seeder`, `ecommerce-sns-cleanup`, `ecommerce-stack-cleanup`) run a controlled shutdown to handle resources that need graceful teardown:

1. Strips SNS alarm actions and purges the SQS FIFO queue to stop new invocations
2. Disables event source mappings and throttles all Lambdas to concurrency 0, then waits 420 seconds for in-flight executions to drain
3. Deletes all log groups created by the stack

As a result, teardown takes longer than a typical `cdk destroy`.

> **Note:** This stack causes **ongoing costs**. Delete the stack after exploration.

## Data Classification

**All checkout flow data (user IDs, orders, payments, audit logs) is entirely synthetic.** No real customer data, PII, or production data is used. 

> **Disclaimer:** This is a sample application for demonstration purposes only. It is not intended for production use.
