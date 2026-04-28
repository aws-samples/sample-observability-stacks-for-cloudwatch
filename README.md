# Sample Observability Stacks for CloudWatch

Sample Observability Stacks for CloudWatch provides sample applications that demonstrate Amazon CloudWatch features in an interactive manner. It features 3 industry use cases encompassing Ecommerce Marketplace, Security Operations, and AgenticAI Operations that generate observability data, enabling exploration of CloudWatch features. Along with the sample applications, it includes a guided CLI-based experience that manages the lifecycle of these applications and assists with feature exploration.

It includes three independent stacks:

**1. Ecommerce Stack** — A fully simulated e-commerce marketplace with multiple microservices that continuously execute user checkout flows, generating application logs, business metrics, and operational alarms. Use this stack to explore Log Groups, Live Tail, Log Insights, Contributor Insights, Alarms, Dashboards, and CloudTrail — all driven by continuous synthetic traffic that mimics real customer behavior.

**2. SecurityOps Stack** — A security simulation environment that produces VPC Flow Logs, CloudTrail events, and security telemetry across a private VPC with no internet egress. Use this stack to explore Telemetry Pipelines, S3 Table Integration, Network Synthetic Monitor, Alarms, Log Insights, and Dashboards in a realistic threat-detection scenario.

**3. AgenticAI Stack** — A sample AWS Support Agent powered by Bedrock AgentCore that handles support inquiries end-to-end, routing queries to specialized sub-agents for AWS-specific and general questions. A CloudWatch Synthetics Canary continuously invokes the agent, and you can also interact with it directly through the CLI. Every invocation produces traces, logs, and evaluation metrics, letting you explore the AgentCore Console, GenAI Observability, Application Signals & Tracing, Log Insights, Alarms, Dashboards, Synthetic Canaries, and Online Evaluation against live agent interactions.

Each stack can be deployed and torn down independently from the CLI.

> ⚠️ **DISCLAIMER**: This deployment creates AWS resources in your AWS account that will incur charges. Remember to clean up resources directly after you complete the guide to avoid further costs.

## Getting Started

### Prerequisites

| Tool            | Version    | Verification Command          | Platform              |
| --------------- | ---------- | ----------------------------- | --------------------- |
| Node.js         | 22+        | `node --version`              | macOS, Linux, Windows |
| AWS CLI         | 2.22+      | `aws --version`               | macOS, Linux, Windows |
| AWS Credentials | Configured | `aws sts get-caller-identity` | All platforms         |

**Supported Operating Systems**: macOS, Linux, Windows (with PowerShell)

**AWS Account** with administrator permissions.

### One-Command Deploy

**macOS / Linux:**

```bash
git clone https://github.com/aws-samples/sample-observability-stacks-for-cloudwatch.git && cd sample-observability-stacks-for-cloudwatch && ./deploy.sh
```

**Windows (PowerShell):**

```powershell
git clone https://github.com/aws-samples/sample-observability-stacks-for-cloudwatch.git; cd sample-observability-stacks-for-cloudwatch; .\deploy.ps1
```

## Interactive CLI

The launcher scripts check prerequisites and dependencies, then start the interactive CLI:

**macOS / Linux:**

```bash
./deploy.sh
```

**Windows (PowerShell):**

```powershell
.\deploy.ps1
```

The CLI guides you through:

- Dependency checks and guided installation if needed
- Deployment of the CloudFormation stack
- CloudWatch feature exploration with direct AWS Console links
- Step-by-step instructions for common monitoring tasks

> **Note:** The CLI provides direct links to the AWS Console. Make sure you're logged into the same AWS account in your browser to access them.

## Direct Deploy (CDK)

If you prefer to deploy stacks directly without the interactive CLI:

**Deploy individual stacks:**

```bash
# Ecommerce Stack
npx cdk deploy EcommerceMarketplaceSampleApplication --require-approval never

# SecurityOps Stack
npx cdk deploy SecurityOpsSampleApplication --require-approval never

# AgenticAI Stack
npx cdk deploy AgenticAISampleApplication --require-approval never
```

**Deploy all stacks at once:**

```bash
npx cdk deploy --all --require-approval never
```

> Note: Run `npm install` first if you haven't already. If deploying the AgenticAI stack directly (outside the CLI), enable **Transaction Search** in your CloudWatch settings (`CloudWatch → Settings → X-Ray Traces → Transaction Search`) in order to capture traces. Remember to turn it off after teardown if it's no longer needed, as it may incur additional charges.

## Teardown

To remove all deployed resources, you have two options:

**Option 1: Using the CLI (Recommended)**

The CLI has a teardown option in each stack's menu. Select it and confirm to remove the stack.

**Option 2: Using CDK directly**

```bash
npx cdk destroy EcommerceMarketplaceSampleApplication
npx cdk destroy SecurityOpsSampleApplication
npx cdk destroy AgenticAISampleApplication
```

## Project Structure

```
sample-observability-stacks-for-cloudwatch/
├── bin/
│   └── app.ts                   # CDK app entry point
├── deploy.sh / deploy.ps1       # Deployment scripts
├── lib/
│   ├── ecommerce-stack.ts       # Ecommerce CDK infrastructure
│   ├── securityops-stack.ts     # SecurityOps CDK infrastructure
│   ├── agenticai-stack.ts       # AgenticAI CDK infrastructure
│   ├── ecommerce/               # Ecommerce dashboards, alarms, queries
│   ├── securityops/             # SecurityOps dashboards, alarms, queries
│   ├── agenticai/               # AgenticAI dashboards, alarms, queries
│   └── constructs/              # Shared reusable CDK constructs
├── cli/                         # Interactive CLI (React/Ink)
│   ├── main.tsx                 # CLI entry point
│   ├── screens/                 # Screen components
│   ├── components/              # Shared UI components
│   └── state/                   # State management
└── app/
    ├── ecommerce/               # Ecommerce Lambda handlers
    ├── security/                # SecurityOps Lambda handlers
    └── agenticai/               # AgenticAI handlers and Docker assets
```

## Documentation

Detailed documentation for each stack is available in the [`docs/`](docs/) folder see [Ecommerce Stack](docs/ecommerce-stack.md), [SecurityOps Stack](docs/securityops-stack.md), and [AgenticAI Stack](docs/agenticai-stack.md).

For development setup, linting, and contribution guidelines, see the [Development Guide](docs/development-guide.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the [LICENSE](LICENSE) file.

Third-party licenses are documented in [THIRD-PARTY-LICENSES](THIRD-PARTY-LICENSES).

## Learn More

- [AWS CloudWatch Documentation](https://docs.aws.amazon.com/cloudwatch/)
- [AWS CDK Documentation](https://docs.aws.amazon.com/cdk/)
