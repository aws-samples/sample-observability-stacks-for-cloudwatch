# AGENTS.md — sample-observability-stacks-for-cloudwatch

AI agent instructions for working with this repository. This file follows the [AGENTS.md](https://agents.md) cross-tool standard and is compatible with Claude Code, Cursor, GitHub Copilot, Codex, Kiro, and other AI coding assistants.

## Project Overview

An interactive AWS CDK application that deploys three sample observability stacks into a user's AWS account to demonstrate Amazon CloudWatch features. It features 3 industry use cases encompassing Ecommerce Marketplace, Security Operations, and AgenticAI Operations that generate observability data, enabling exploration of CloudWatch features. It also includes a guided CLI-based experience that manages the lifecycle of these applications and assists with feature exploration. See [README.md](README.md) for documentation.


## Tech Stack

- **Infrastructure**: AWS CDK v2 (TypeScript), `aws-cdk-lib ^2.250.0`
- **Lambda handlers**: Python 3.14
- **CLI**: React 18 + Ink 4 (terminal UI framework)
- **Execution**: `tsx` (TypeScript execution without pre-compilation)
- **Module system**: ESM (`"type": "module"`, `NodeNext` resolution)
- **Linting**: ESLint 9 flat config (TypeScript/JSX), Prettier, Ruff (Python)
- **Security**: ASH (checkov, npm-audit, bandit, detect-secrets, cdk-nag, semgrep)

## Setup & Dependencies

### Prerequisites

The launcher scripts (`deploy.sh` / `deploy.ps1`) run preflight checks and exit with install instructions if anything is missing. When helping a user get set up, ensure all of the following are installed and available on the system PATH so preflight checks pass.

| Dependency | Minimum Version | Check Command | What the script validates |
|------------|----------------|---------------|--------------------------|
| Node.js | 22.0.0 | `node -v` | Binary on PATH, major version ≥ 22 |
| npx | (bundled with Node) | `npx --version` | Binary on PATH (ships with Node.js) |
| AWS CLI | 2.22.0 | `aws --version` | Binary on PATH, version ≥ 2.22.0 |
| AWS credentials | — | `aws sts get-caller-identity` | Returns an account ID (not expired) |

### Helping users pass preflight checks

If a prerequisite is missing or outdated, guide the user to install or upgrade it for their specific OS. The deploy scripts themselves print platform-specific install suggestions when a check fails — refer the user to run `./deploy.sh` (macOS/Linux) or `.\deploy.ps1` (Windows) and follow the printed guidance.

On Windows, remind users to close and reopen PowerShell after installing Node.js or AWS CLI so PATH changes take effect.

If `aws sts get-caller-identity` fails, help the user configure credentials appropriate to their setup (long-term keys, SSO, named profiles, etc.).

The script also auto-runs `npm install` if `node_modules/` is missing — no manual dependency install step is needed.

### Common Issues

- **"Cannot find module"**: Run `npm install`
- **CDK version mismatch**: `aws-cdk-lib` and `@aws-cdk/aws-lambda-python-alpha` must be compatible. Both pinned to `^2.250.0`
- **AWS credentials expired**: Re-authenticate. The CLI validates via `aws sts get-caller-identity`
- **CLI state out of sync**: If the CLI shows a stack as deployed/destroyed but AWS says otherwise (e.g., after a failed deploy or manual `cdk destroy`), exit the CLI and re-run `./deploy.sh` or `.\deploy.ps1`. On startup the CLI polls AWS for actual stack status and reconciles its local state.
- **Any CLI issue**: If the CLI behaves unexpectedly, exit and re-run `./deploy.sh` or `.\deploy.ps1`. It re-checks everything on startup.
- **Console links don't work**: The user must be logged into the AWS Console in their browser with the same AWS account used by the CLI. If they're in a different account, the console links will show errors or empty pages.

## Running the Application

```bash
# macOS / Linux
./deploy.sh

# Windows (PowerShell)
.\deploy.ps1
```

The launcher scripts handle preflight checks, `npm install`, and start the interactive CLI. All stack deployment, teardown, and feature exploration happens through the CLI.

## Project Structure

```
bin/app.ts                  # CDK app entry — instantiates all 3 stacks
lib/
  ecommerce-stack.ts        # Ecommerce CDK stack
  securityops-stack.ts      # SecurityOps CDK stack
  agenticai-stack.ts        # AgenticAI CDK stack
  constructs/               # Shared reusable CDK constructs
  ecommerce/                # Ecommerce CloudWatch resources (alarms, dashboard, queries, contributor-insights)
  securityops/              # SecurityOps CloudWatch resources
  agenticai/                # AgenticAI CloudWatch resources (agent-runtime, build-pipeline, evaluation, canary)
app/
  ecommerce/                # Python Lambda handlers for ecommerce simulation
  security/                 # Python Lambda handlers for security simulation
  agenticai/                # Agent code + Dockerfile, canary handler, codebuild trigger, stack cleanup
cli/
  main.tsx                  # CLI entry point
  screens/                  # Screen components
  components/               # Shared UI components
  aws.js                    # AWS CLI wrapper
  constants.js              # Feature lists, phase configs, alarm names
  state.js                  # State persistence
docs/                       # Stack documentation and architecture diagrams
deploy.sh / deploy.ps1      # Launcher scripts
```


## Key Conventions

- **ESM everywhere**: All imports use `.js` extensions (even for `.ts` files). Required by `NodeNext` module resolution.
- **No build step**: CDK and CLI run via `npx tsx` — no compilation needed.
- **Each stack is independent**: No cross-stack dependencies. Deploy/destroy any stack without affecting others.
- **Shared constructs**: Reusable CDK patterns in `lib/constructs/`
- **Python handlers**: Lambda functions and custom resource handlers organized under `app/<domain>/`.
- **State persistence**: CLI saves deployment state to `.cwl_sample_stacks_state` (deployed stacks, region, visited features).

## The Three Stacks

### Ecommerce Marketplace → [docs/ecommerce-stack.md](docs/ecommerce-stack.md)
Simulates an e-commerce marketplace with multiple microservices (Search → Auth → Orders → Payments → Audit). SQS FIFO queue drives a continuous baseline loop. Failure Simulation scenarios (payment gateway failure, auth service degradation) can be triggered on-demand via the CLI. Demonstrates EMF, Field Index Policies, Logs Infrequent Access, Logs Insights, Alarms (static, composite, anomaly detection), Contributor Insights, Dashboard, CloudTrail, and SNS Notifications.

### SecurityOps → [docs/securityops-stack.md](docs/securityops-stack.md)
Simulates a security operations environment with a private VPC, EC2 victim instance, and Lambda-based executors. Baseline traffic runs continuously; simulated attack phases (reconnaissance, escalation, cleanup) are triggered on-demand. Demonstrates VPC Flow Logs, Telemetry Pipelines (OCSF v1.5), S3 Table Integration, Network Synthetic Monitor, Metric Filter Alarms, Logs Insights, Dashboard, Field Index Policies, and CloudTrail.

### AgenticAI → [docs/agenticai-stack.md](docs/agenticai-stack.md)
Deploys a Bedrock AgentCore multi-agent system (Classifier → AWS Support Agent / General Agent) built with the Strands Agents SDK, auto-instrumented with OpenTelemetry. Traffic generated by a Synthetics Canary (every 1 minute) and manual CLI invocations. Demonstrates GenAI Observability, APM & Distributed Tracing, Transaction Search, Synthetics Canary, Online Evaluation, Alarms, Metric Filters, Dashboard, and Logs Insights.

## Contributing & Development

For development setup, CLI architecture, coding conventions, linting, and contribution guidelines, see [docs/development-guide.md](docs/development-guide.md). For security scanning and pre-commit hooks, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Security Notes

- **No public endpoints**: None of the stacks expose internet-facing resources
- **Scoped IAM**: Lambda execution roles use minimum required permissions. SecurityOps attack API calls are blocked by explicit deny policies
- **Pre-commit hooks**: ESLint, Prettier, and Ruff run on commit. ASH runs via `npm run run-ash`
- **Do not commit secrets**: No credentials, API keys, or tokens in source code
- See [CONTRIBUTING.md](CONTRIBUTING.md) for more details


