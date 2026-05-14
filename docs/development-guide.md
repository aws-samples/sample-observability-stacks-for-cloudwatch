# Development Guide

This guide covers setup, coding conventions, CLI architecture, and contribution guidelines for **sample-observability-stacks-for-cloudwatch**.

For prerequisites, installation, and running the CLI, see [README.md](../README.md). For stack-specific documentation, see:
- [Ecommerce Stack](ecommerce-stack.md)
- [SecurityOps Stack](securityops-stack.md)
- [AgenticAI Stack](agenticai-stack.md)

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| IaC | AWS CDK v2 (TypeScript 5.9, ES2022, NodeNext modules) |
| Lambda Handlers | Python 3.14 |
| AgentCore Container | Python 3.13 |
| CLI | React 18 + Ink 4 (terminal UI) |
| CDK Runner | `tsx` (TypeScript execution without compile) |
| Linting | ESLint 9 (flat config) + Prettier + Ruff (Python) |
| Security | ASH (checkov, npm-audit, bandit, detect-secrets, cdk-nag, semgrep) |

---

## Project Structure

```
sample-observability-stacks-for-cloudwatch/
├── bin/app.ts                    # CDK app entry point
├── lib/                          # CDK stack definitions & constructs
│   ├── ecommerce-stack.ts
│   ├── securityops-stack.ts
│   ├── agenticai-stack.ts
│   ├── constructs/               # Shared reusable CDK constructs
│   ├── ecommerce/                # Ecommerce sub-constructs (alarms, dashboards, queries, contributor-insights)
│   ├── securityops/              # SecurityOps sub-constructs
│   └── agenticai/                # AgenticAI sub-constructs (agent-runtime, build-pipeline, evaluation, canary, alarms, dashboards, queries)
├── app/                          # Lambda handler code (Python)
│   ├── ecommerce/                # Ecommerce handlers
│   ├── security/                 # SecurityOps handlers
│   ├── agenticai/                # AgenticAI handlers + agent/ (Dockerfile, agent code)
│   └── shared/                   # Shared code reused across stacks
├── cli/                          # Interactive terminal UI (React/Ink)
│   ├── main.tsx                  # CLI entry point
│   ├── screens/                  # Screen components
│   ├── components/               # Reusable UI components
│   ├── aws.js                    # AWS CLI wrapper
│   ├── constants.js              # Feature lists, phase configs, alarm names
│   └── state.js                  # State persistence
├── docs/                         # Documentation
│   └── images/                   # Architecture diagrams
├── deploy.sh / deploy.ps1        # Launcher scripts (macOS/Linux / Windows)
├── eslint.config.mjs             # ESLint flat config
├── ruff.toml                     # Python linting config
├── tsconfig.json                 # TypeScript config
├── .pre-commit-config.yaml       # Pre-commit hooks
```

---

## Getting Started

```bash
git clone https://github.com/aws-samples/sample-observability-stacks-for-cloudwatch.git
cd sample-observability-stacks-for-cloudwatch
npm install
```

Verify AWS credentials: `aws sts get-caller-identity`

Launch the CLI:

```bash
./deploy.sh          # macOS/Linux
.\deploy.ps1         # Windows PowerShell
```

The launcher scripts validate prerequisites (Node.js ≥ 22, AWS CLI ≥ 2.22.0, valid credentials), install dependencies if needed, then start `npx tsx cli/main.tsx`.

---

## CDK Operations

| Operation | Command |
|-----------|---------|
| Synthesize templates | `npx cdk synth` |
| Deploy a stack | `npx cdk deploy <StackName>` |
| Compare with deployed | `npx cdk diff` |
| Destroy a stack | `npx cdk destroy <StackName>` |

Stack IDs: `EcommerceMarketplaceSampleApplication`, `SecurityOpsSampleApplication`, `AgenticAISampleApplication`

---

## CLI Architecture

The CLI is a React/Ink terminal application with screen-based navigation. Each screen represents a distinct view (deployment, feature exploration, phase injection, teardown, etc.), and transitions occur based on user selections.

Key components:
- **`main.tsx`** — entry point, renders the App component
- **`screen-router.tsx`** — maps screen names to components
- **`state-context.tsx`** — React context for deployment state (region, deployed stacks, visited features)
- **`aws.js`** — wraps all AWS CLI calls via `execFileSync`/`spawn`
- **`constants.js`** — feature lists, phase configurations, alarm names per stack
- **`state.js`** — persists state to `.cwl_sample_stacks_state` JSON file

### Keyboard Controls

| Key | Action |
|-----|--------|
| ↑ / ↓ | Navigate menu options |
| Enter | Select |
| y / n | Confirm/decline prompts |
| Ctrl+C | Save state and exit |

---

## Shared CDK Constructs

Reusable constructs in `lib/constructs/`:

| Construct | Description |
|-----------|-------------|
| `IndexedLogGroup` | Log Group with field index definitions |
| `LambdaWithLogGroup` | Lambda function with an associated log group |
| `FifoQueueWithDlq` | FIFO SQS queue with a dead-letter queue |
| `CloudTrailWithBucket` | CloudTrail trail with an S3 bucket |
| `MetricFilterAlarm` | Metric filter with an alarm |

```typescript
import { IndexedLogGroup, LambdaWithLogGroup } from './constructs/index.js';
```

---

## Linting & Formatting

**TypeScript/JSX:**

```bash
npm run lint          # ESLint check
npm run lint:fix      # ESLint auto-fix
npm run format:check  # Prettier check
npm run format        # Prettier auto-format
```

See `eslint.config.mjs` for ESLint config (TypeScript, React, React Hooks plugins).

**Python:**

```bash
ruff check app/       # Lint
ruff format app/      # Format
```

See `ruff.toml` for config (target Python 3.13, double quotes, 88-char lines).

### Pre-commit Hooks

ESLint, Prettier, and Ruff run automatically on commit via the pre-commit framework:

```bash
pip install pre-commit
pre-commit install
```

---

## Code Style

- **ESM imports** — all imports use `.js` extensions (NodeNext module resolution)
- **TypeScript** — strict mode, ES2022 target, `react-jsx` transform. See `tsconfig.json`
- **React/Ink** — JSX files use `.tsx`. No manual `React` import needed
- **Python** — double quotes, 88-char lines, space indentation. Handlers organized under `app/<scenario>/`

---

## Security

### ASH Scanning

The project uses [ASH (Automated Security Helper)](https://github.com/awslabs/automated-security-helper) with checkov, npm-audit, bandit, detect-secrets, cdk-nag, and semgrep.

```bash
npm run run-ash
# or: pre-commit run --hook-stage manual ash
```

Run ASH before opening pull requests.

### Guidelines

- Never commit secrets, API keys, or credentials
- CDK enforces least-privilege IAM (`@aws-cdk/aws-iam:minimizePolicies: true`)
- S3 public access blocked by default
- Report security vulnerabilities through the [AWS vulnerability reporting page](https://aws.amazon.com/security/vulnerability-reporting/) — not through GitHub issues

---

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full contribution workflow (fork → modify → test → PR).

- Report bugs and feature requests via GitHub issues
- Run all checks before submitting: `npm run lint`, `ruff check app/`, `npx cdk synth`, `npm run run-ash`
- Look for `help wanted` labels for contribution ideas

---

## License

MIT-0. See [LICENSE](../LICENSE) and [THIRD-PARTY-LICENSES](../THIRD-PARTY-LICENSES).
