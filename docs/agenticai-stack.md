# AgenticAI Sample Application

This sample application demonstrates how CloudWatch can be used to observe GenAI workloads — tracing requests end-to-end, monitoring token usage and latency, and continuously evaluating agent response quality. It deploys a multi-agent system hosted on Bedrock AgentCore, auto-instrumented with OpenTelemetry, that answers user questions about AWS services. Traffic is generated automatically by a Synthetics Canary and through manual user invocations via the CLI. See [CloudWatch Features Demonstrated](#cloudwatch-features-demonstrated) for the full list of features covered.

## CloudWatch Features Demonstrated

- **GenAI Observability** — OpenTelemetry spans capturing token usage, model latency, time-to-first-token, user sessions, etc. Provides visibility into how the agents interact with each other and with the underlying foundation model
- **APM & Distributed Tracing** — monitor agent runtime health and trace requests end-to-end, enabling visibility across service boundaries
- **Transaction Search** — search and analyze individual traces across services. During deployment, the CLI ensures X-Ray Transaction Search is enabled with 100% sampling, writing trace data to CloudWatch Logs for querying
- **Synthetics Canary** — automated health checks that invoke the agent every 1 minute with test prompts, monitoring availability and response latency
- **Online Evaluation** — continuous quality assessment of agent responses using built-in evaluators (Helpfulness, Correctness, GoalSuccessRate) at 100% sampling
- **Alarms** — monitor operational health and alert on issues like missing invocations, high token usage, resource utilization, and canary failures
- **Metric Filters** — extract custom metrics from log events for tracking errors, invocations, and tool usage
- **Dashboard** — a pre-built CloudWatch dashboard covering runtime metrics, latency, token usage, per-agent breakdown, and canary health
- **Logs Insights** — query and analyze log data. 16 pre-built saved queries included

## Architecture

<p align="center">
  <img src="images/agenticai-architecture.png" alt="AgenticAI Architecture" width="800">
</p>

The application is built around three layers:

- **CLI Layer** — a React/Ink terminal application that guides users through deployment (triggers the [build pipeline](#build-pipeline) and AgentCore setup), sending prompts to the agent, CloudWatch feature exploration with direct AWS Console links, and tearing down all resources.
- **Agent Layer** — a containerized Python app using the Strands Agents SDK, deployed as a Bedrock AgentCore Runtime. Built via CodeBuild (ARM64) and pushed to ECR. See [Agent Architecture](#agent-architecture) for the multi-agent design and [Build Pipeline](#build-pipeline) for the deployment flow.
- **Observability Layer** — pre-configured [CloudWatch resources](#cloudwatch-features-demonstrated) deployed alongside the agent: `aws-opentelemetry-distro` for spans/traces, metric filters, alarms, dashboard, saved queries, Synthetics Canary, and AgentCore Online Evaluation.

## Build Pipeline

The agent is built and deployed through a CDK-orchestrated pipeline:

1. CDK uploads the agent source code (`app/agenticai/agent/`) to S3
2. A CodeBuild project (ARM64) builds the Docker image and pushes it to ECR
3. A Custom Resource Lambda triggers the build and polls until completion
4. The AgentCore Runtime pulls the image from ECR and runs the containerized agent

The Docker image is based on Python 3.11-slim, runs as a non-root user, and is auto-instrumented with OpenTelemetry (see [Observability Setup](#observability-setup)).

## Observability Setup

The agent's observability is configured automatically through `aws-opentelemetry-distro` — AWS's distribution of OpenTelemetry for Python. The Dockerfile runs the agent via `opentelemetry-instrument python -m aws_support_agent`, which auto-instruments all library calls (including Bedrock API calls via `boto3`) **without any tracing code in the application**. This automatically captures GenAI-specific spans — model ID, input/output token counts, latency, time-to-first-token, and finish reasons — for every Bedrock invocation. The spans are written to the `aws/spans` CloudWatch log group where they can be queried and visualized through the pre-built dashboard and saved queries.

## Agent Architecture

The agent uses a multi-agent graph built with the Strands Agents SDK (`GraphBuilder`):

- **Classifier** — routes incoming queries by labeling them `AWS` or `GENERAL`
- **AWS Support Agent** — handles AWS queries using the `aws_faq_lookup` tool, a static mock tool added to demonstrate tool call observability in CloudWatch. It returns hardcoded FAQ responses rather than making real API calls
- **General Agent** — handles non-AWS queries with no tools

Model: `us.amazon.nova-2-lite-v1:0` via Bedrock. Execution timeout: 300 seconds.

No real AWS account data is accessed — the agent only uses a hardcoded FAQ knowledge base.

## Traffic Generation

The Synthetics Canary (`agenticai-agent-health`) starts automatically after deployment — no user action is needed to begin generating telemetry.

- Runs every 1 minute
- Randomly picks from two test prompts: `"Tell me about Amazon S3"` (routes to AWS Support Agent) or `"What is 2 multiplied by 2? Just give me the answer."` (routes to General Agent)
- Injects W3C `traceparent` header for end-to-end trace correlation from canary through AgentCore to Bedrock

Users can also send custom prompts to the agent through the CLI to generate additional telemetry and observe the agent's behavior in real time.

It may take a few minutes after deployment for the initial telemetry to appear in CloudWatch dashboards and alarms.

## Online Evaluation

AgentCore Online Evaluation continuously assesses agent response quality:

- **Evaluators**: `Builtin.Helpfulness`, `Builtin.Correctness`, `Builtin.GoalSuccessRate`
- **Sampling**: 100% of invocations

The evaluation configuration is deployed with the stack — users just need to enable it through the CLI or console. It may take a few minutes after enabling for evaluation results to start appearing in CloudWatch Logs. 

## Stack Cleanup

All resources in the stack are configured with `RemovalPolicy.DESTROY`, so CloudFormation deletes them automatically on `cdk destroy`. Additionally, a Custom Resource Lambda runs a controlled shutdown:

1. Stops the Synthetics Canary to prevent new artifacts and invocations
2. Deletes all log groups matching stack prefixes (`/aws/lambda/`, `/aws/bedrock-agentcore/`, `/aws/codebuild/`, canary logs)
3. Deletes its own log group last

X-Ray Transaction Search is an account-level setting and is **not turned off on stack deletion** — auto-disabling it could affect other applications in the account that depend on it. It must be disabled manually if no longer needed.



> **Note:** This stack causes **ongoing costs**. Delete the stack after exploration.

> **Disclaimer:** This is a sample application for demonstration purposes only. It is not intended for production use.
