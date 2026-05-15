/**
 * Feature definitions and app constants for the CLI.
 */

export const FEATURES = [
  {
    name: 'Log Groups',
    key: 'log_groups',
    shortDescription: 'centralized log storage',
    description:
      'Log Groups are organizational containers for application logs in CloudWatch. ' +
      'Each service writes to a dedicated log group, providing structured access to log data.\n\n' +
      'This deployment creates log groups across multiple services, each corresponding to a ' +
      'component of the Ecommerce workflow (orders, payments, inventory, etc.).\n\n' +
      'Select any log group to view its log streams, then select a stream ' +
      'to inspect individual log events.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:log-groups',
    extraLinks: [
      {
        label: 'All Ecommerce Log Groups',
        description: 'View all /ecommerce/ log groups',
        urlTemplate:
          'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:log-groups$3FlogGroupNameFilter$3D%2Fecommerce%2F',
      },
      {
        label: 'Audit Logs (Infrequent Access)',
        description: 'IA is a lower-cost log class for logs you rarely query',
        urlTemplate:
          'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:log-groups/log-group/$252Fecommerce$252Faudit',
      },
    ],
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogsConcepts.html',
  },
  {
    name: 'Live Tail',
    key: 'live_tail',
    shortDescription: 'real-time log streaming',
    description:
      'Live Tail provides real-time log streaming across multiple log groups simultaneously.\n\n' +
      "Select all /ecommerce/* log groups, click 'Start' to begin streaming, then start a simulation phase.\n" +
      'Use the highlight feature to color-code terms in the stream (e.g., highlight INFO, WARN, ERROR).',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:live-tail',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogs_LiveTail.html',
  },
  {
    name: 'Alarms',
    key: 'alarms',
    shortDescription: 'metric threshold alerts',
    description:
      'CloudWatch Alarms monitor metrics and trigger automated actions when defined thresholds are breached, ' +
      'such as notifications for elevated error rates or increased latency.\n\n' +
      'This deployment includes standard threshold alarms, composite alarms that combine multiple signals ' +
      'with AND/OR logic, and anomaly detection alarms that use ML to detect unusual patterns.\n\n' +
      'You can set up alarm notifications by going to the main screen and selecting Alarm Notifications.\n\n' +
      "Select 'In alarm' to view currently triggered alarms. Select any alarm name to review its history, " +
      'threshold graph, and linked actions.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#alarmsV2:',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Alarms.html',
  },
  {
    name: 'Log Insights',
    key: 'log_insights',
    shortDescription: 'log query and analysis',
    description:
      'CloudWatch Logs Insights provides an interactive query language for searching and analyzing ' +
      'log data. It supports filtering, aggregation, and visualization of results.\n\n' +
      'This deployment includes saved queries across three query languages (CWLI, PPL, SQL), covering ' +
      'orders, payments, debugging, operations, security, and CloudTrail analysis.\n\n' +
      'Use the property selector in the console to explore available facets and apply filters ' +
      'to refine your query results by specific dimensions.\n\n' +
      "Select any log event to expand it, then use 'View surrounding logs' " +
      'to examine the full request flow across services.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:logs-insights',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AnalyzingLogData.html',
  },
  {
    name: 'Contributor Insights',
    key: 'contributor_insights',
    shortDescription: 'top contributor analysis',
    description:
      'Contributor Insights analyzes log data to identify top contributors across key dimensions, ' +
      'such as users generating the most errors, products with the highest order volume, or the busiest services.\n\n' +
      'This deployment creates 8 rules tracking e-commerce patterns: top users, top error sources, ' +
      'busiest sellers, most-ordered products, and more.\n\n' +
      'Select any rule name to view its report. The graphs display the top-N ' +
      'contributors over time. Use the time range selector to focus on ' +
      'specific periods.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#contributor-insights:rules',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/ContributorInsights.html',
  },
  {
    name: 'CloudTrail',
    key: 'cloudtrail',
    shortDescription: 'API activity audit trail',
    description:
      'CloudTrail records every API call made in your AWS account, capturing the identity, ' +
      'timestamp, and source of each action. It serves as a comprehensive audit log for your environment.\n\n' +
      'A dedicated CloudTrail log group has been provisioned, containing CloudTrail event data. ' +
      'You may review the CloudTrail logs directly, as well as explore the saved Log Insights queries provided.\n\n' +
      'Navigate to the CloudTrail dashboard to review event history. ' +
      "Select 'Event history' in the sidebar to browse recent API calls.",
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudtrail/home?region={region}#/dashboard',
    extraLinks: [
      {
        label: 'Event History',
        description: 'Browse recent API calls',
        urlTemplate: 'https://{region}.console.aws.amazon.com/cloudtrailv2/home?region={region}#/events',
      },
      {
        label: 'CloudTrail Log Group',
        description: 'Events forwarded to CloudWatch Logs',
        urlTemplate:
          'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:log-groups/log-group/$252Fecommerce$252Fcloudtrail',
      },
      {
        label: 'Log Insights Saved Queries',
        description: 'Pre-built CloudTrail queries (Errors, API Activity)',
        urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:logs-insights',
      },
    ],
    docsUrl: 'https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-user-guide.html',
  },
  {
    name: 'Dashboard',
    key: 'dashboard',
    shortDescription: 'unified metrics overview',
    description:
      'CloudWatch Dashboards provide a consolidated view of key metrics, alarm states, ' +
      'and operational data in a single interface.\n\n' +
      'This deployment creates a dashboard with Lambda invocations, errors, ' +
      'latency percentiles, EMF business metrics, and alarm status widgets.\n\n' +
      'Each widget is interactive. Select a metric line to drill down into details. ' +
      'Use the time range picker at the top-right to adjust the viewing window.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#dashboards:name=EcommerceMarketplace-Dashboard',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Dashboards.html',
  },
];

export const CDK_STACK_NAME = 'EcommerceMarketplaceSampleApplication';
export const STATE_FILE = '.cwl_sample_stacks_state';
export const POLL_INTERVAL = 10;

export const NOTIFICATION_ALARM_NAMES = ['Ecommerce-Auth-Error-Spike', 'Ecommerce-Auth-Latency'];

// --- SecurityOps Stack Constants ---

export const SECURITY_CDK_STACK_NAME = 'SecurityOpsSampleApplication';

export const SECURITY_FEATURES = [
  {
    name: 'Log Groups',
    key: 'security_log_groups',
    shortDescription: 'security scenario log storage',
    description:
      'SecurityOps Log Groups store security simulation logs in the deployed region. ' +
      'Each component writes to a dedicated log group under the /securityops/ prefix.\n\n' +
      'This deployment creates multiple log groups, some of them are: vpc-flow-logs, network-scanner, ' +
      'api-caller, and cloudtrail — capturing VPC Flow Logs from simulated network scans, ' +
      'structured application logs from the Network Scanner and API Caller Lambdas, ' +
      'and CloudTrail management events.\n\n' +
      'Select any log group to view its log streams.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:log-groups$3FlogGroupNameFilter$3D/securityops',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogsConcepts.html',
  },
  {
    name: 'Live Tail',
    key: 'security_live_tail',
    shortDescription: 'real-time security log streaming',
    description:
      'Live Tail provides real-time log streaming across multiple log groups simultaneously.\n\n' +
      "Select all /securityops/* groups, then click 'Start' to begin streaming.\n" +
      'Use the filter bar to narrow results by keyword.\n' +
      'Simulation phase names can be highlighted in the /aws/lambda/securityops-orchestrator log group.\n' +
      'Use the highlight feature to color-code terms in the stream.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:live-tail',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogs_LiveTail.html',
  },
  {
    name: 'CloudTrail',
    key: 'security_cloudtrail',
    shortDescription: 'security API activity audit trail',
    description:
      'AWS CloudTrail enables operational auditing, governance, and compliance for your AWS account. ' +
      'Actions taken by users, roles, or AWS services are recorded as events, covering the ' +
      'AWS Management Console, CLI, and API calls.\n\n' +
      'CloudTrail captures all management API calls in the deployed region, ' +
      'including the simulated suspicious API activity generated by the API Caller Lambda.\n\n' +
      'CloudTrail Insights is enabled to detect unusual API call rate and error rate anomalies.\n\n' +
      'OCSF transformation has been applied to CloudTrail logs using CloudWatch Pipelines, ' +
      'available in the CloudTrail log group.\n\n' +
      'Visit the CloudTrail dashboard to review event history.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudtrail/home?region={region}#/dashboard',
    docsUrl: 'https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-user-guide.html',
  },
  {
    name: 'CloudWatch Pipelines',
    key: 'security_cw_pipelines',
    shortDescription: 'log transformation and delivery',
    description:
      'CloudWatch Pipelines is a fully managed data collector that ingests, transforms, and routes ' +
      'log data from AWS services and custom sources. Built-in processors enrich, filter, and ' +
      'standardize logs into formats like OCSF — without managing infrastructure.\n\n' +
      'Output is fully compatible with CloudWatch Logs features including Logs Insights queries, ' +
      'Logs Anomaly Detection, and Live Tail.\n\n' +
      'Pipelines have been configured for AWS CloudTrail and Amazon VPC Flow Logs data sources, ' +
      'with OCSF transformation applied. View them in the CloudWatch console.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#/telemetry-config:pipelines?useCase=All',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/cloudwatch-pipelines.html',
  },
  {
    name: 'S3 Integration',
    key: 'security_s3_integration',
    shortDescription: 'log storage and export',
    description:
      'The S3 Tables Integration makes CloudWatch log data available as managed Apache Iceberg tables ' +
      'in a CloudWatch-managed S3 table bucket (aws-cloudwatch). This lets you query logs using ' +
      'analytics engines like Amazon Athena, Amazon Redshift, or any Iceberg-compatible tool, ' +
      'and correlate CloudWatch data with non-CloudWatch data sources.\n\n' +
      'Log sources are associated with S3 Tables based on data source name and type. ' +
      'CloudTrail and VPC Flow Logs are currently configured as data sources. ' +
      'Data retention in the S3 table bucket matches the retention policy set for the log group.\n\n' +
      'Use the S3 Tables link below to browse the table bucket and view SecurityOps logs.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#settings:/s3t-integration/manage',
    extraLinks: [
      {
        label: 'S3 Tables',
        urlTemplate: 'https://{region}.console.aws.amazon.com/s3/table-buckets/aws-cloudwatch?region={region}',
      },
    ],
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/s3-tables-integration.html',
  },
  {
    name: 'Network Monitoring',
    key: 'security_network_monitoring',
    shortDescription: 'network synthetic probes',
    description:
      'CloudWatch Network Synthetic Monitor actively probes the SecurityOps VPC subnet using ICMP, ' +
      'measuring round-trip latency and packet loss for the EC2 instance running a lightweight static server in the VPC.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#/network-monitor:monitors/SecurityOps-NetworkMonitor-v2',
    docsUrl:
      'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-Network-Monitoring-Sections.html',
  },
  {
    name: 'Alarms',
    key: 'security_alarms',
    shortDescription: 'security metric threshold alerts',
    description:
      'SecurityOps Alarms monitor security metrics and trigger alerts when thresholds are breached. ' +
      'Most alarms use metric filters to extract custom metrics from log groups.\n\n' +
      "Select 'In alarm' to view currently triggered alarms. Select any alarm name to review its " +
      'history, threshold graph, and linked actions.\n\n' +
      '💡 Tip: To trigger specific alarms, go to the SecurityOps main menu and use Start Simulation Phase ' +
      'to run different security scenarios (reconnaissance, escalation, cleanup).',
    urlTemplate:
      "https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#alarmsV2:?~(search~'SecurityOps)",
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Alarms.html',
  },
  {
    name: 'Log Insights',
    key: 'security_log_insights',
    shortDescription: 'security log query and analysis',
    description:
      'CloudWatch Logs Insights lets you search and analyze SecurityOps log data using an interactive query language.\n\n' +
      'This deployment includes 14 saved queries organized into 2 categories:\n' +
      '  • VPC Flow Logs (7)\n' +
      '  • CloudTrail (7)\n\n' +
      'Since VPC Flow Logs and CloudTrail logs are transformed into OCSF format via CloudWatch Pipelines, ' +
      'the queries are written to match the OCSF schema.\n\n' +
      '💡 Tip: Use Start Simulation Phase from the SecurityOps menu to generate activity, then run these queries ' +
      'to analyze the results.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:logs-insights',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AnalyzingLogData.html',
  },
  {
    name: 'Dashboard',
    key: 'security_dashboard',
    shortDescription: 'security metrics overview',
    description:
      'The SecurityOps Overview dashboard provides a consolidated view of security simulation metrics, ' +
      'alarm states, and operational data in a single interface.\n\n' +
      'Widgets include Lambda invocations per executor, error rates across scenario phases, ' +
      'and alarm status for all SecurityOps components.\n\n' +
      'Each widget is interactive. Select a metric line to drill down into details. ' +
      'Use the time range picker at the top-right to adjust the viewing window.\n\n' +
      'Some widgets may not display data until simulation phases have been started.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#dashboards:name=SecurityOps-Dashboard',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Dashboards.html',
  },
  {
    name: 'DevOps Agent',
    key: 'security_devops_agent',
    shortDescription: 'automated incident investigation',
    description:
      'AWS DevOps Agent investigates incidents and identifies operational improvements as an ' +
      'experienced DevOps engineer, correlating telemetry, code, and deployment data.\n\n' +
      'In this stack, EventBridge routes SecurityOps-* alarm state changes to a webhook forwarder, ' +
      'which auto-starts an investigation — no manual action needed.\n\n' +
      'You can also chat with the agent in the Agent Space console ("Operator access") to query ' +
      'system health or explore the deployed resources.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/aidevops/home?region={region}',
    docsUrl: 'https://docs.aws.amazon.com/devopsagent/latest/userguide/about-aws-devops-agent.html',
  },
];

export const SECURITY_NOTIFICATION_ALARM_NAMES = [];

// --- AgenticAI Stack Constants ---

export const AGENTICAI_CDK_STACK_NAME = 'AgenticAISampleApplication';

export const AGENTICAI_FEATURES = [
  {
    name: 'Log Groups',
    key: 'agenticai_log_groups',
    shortDescription: 'agent runtime log storage',
    description:
      'AgenticAI Log Groups store agent runtime logs under the /aws/bedrock-agentcore/ prefix. ' +
      'Each Bedrock AgentCore Runtime writes structured logs capturing agent invocations, ' +
      'tool usage, model interactions, and errors.\n\n' +
      'Key log groups:\n' +
      '  • /aws/bedrock-agentcore/runtimes/… — agent runtime logs (invocations, tool use, errors)\n' +
      '  • /aws/bedrock-agentcore/evaluations/… — online evaluation results\n' +
      '  • aws/spans — OpenTelemetry span data (traces, tokens, latency, tool calls)\n' +
      '  • /aws/lambda/cwsyn-agenticai-agent-healt-… — Synthetics canary execution logs\n' +
      '  • /aws/codebuild/… — Docker image build logs\n\n' +
      'Select any log group to view its log streams, then select a stream ' +
      'to inspect individual log events.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:log-groups$3FlogGroupNameFilter$3DAgenticAISampleApplication',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogsConcepts.html',
  },
  {
    name: 'Live Tail',
    key: 'agenticai_live_tail',
    shortDescription: 'real-time agent log streaming',
    description:
      'Live Tail provides real-time log streaming from your agent runtime log groups.\n\n' +
      'Select the /aws/bedrock-agentcore/ runtime log group or aws/spans for trace data, ' +
      "then click 'Start' to begin streaming.\n\n" +
      'You can also stream the canary log group (/aws/lambda/cwsyn-agenticai-agent-healt-…) ' +
      'to watch automated health check results in real time.\n\n' +
      '💡 Tip: Open Live Tail while sending prompts in the AgentCore Playground to watch ' +
      'your agent process requests in real time.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:live-tail',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CloudWatchLogs_LiveTail.html',
  },
  {
    name: 'AgentCore Console',
    key: 'agenticai_agentcore',
    shortDescription: 'agent details and testing sandbox',
    description:
      'The Bedrock AgentCore Console lets you view your deployed agent runtime details, ' +
      'configuration, and status. You can see runtime endpoints, versions, observability ' +
      'metrics (sessions, invocations, error rate, vCPU and memory consumption), and more.\n\n' +
      'The AgentCore Playground provides a testing sandbox where you can send prompts ' +
      'to your agent and see responses in real time — useful for validating agent behavior ' +
      'before integrating into applications.\n\n' +
      'You can also invoke the agent directly from this CLI — select "Invoke Agent" from ' +
      'the AgenticAI main menu to start a conversation.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/bedrock-agentcore/agents/{runtimeName}',
    extraLinks: [
      {
        label: 'Agent Playground',
        urlTemplate: 'https://{region}.console.aws.amazon.com/bedrock-agentcore/playground',
      },
    ],
    docsUrl: 'https://aws.amazon.com/bedrock/agentcore/',
  },
  {
    name: 'GenAI Observability',
    key: 'agenticai_genai_observability',
    shortDescription: 'agent traces, tokens, and latency',
    description:
      'CloudWatch GenAI Observability provides a purpose-built view for monitoring AI agent workloads. ' +
      'It surfaces key metrics like token usage (input/output/cache), model latency, ' +
      'time-to-first-token, tool call patterns, and event loop cycles.\n\n' +
      'The dashboard shows per-invocation traces with full span breakdowns, letting you ' +
      'drill into individual agent conversations to see exactly which model calls and tool ' +
      'invocations occurred, how long each took, and what tokens were consumed.\n\n' +
      'This is the richest observability view for your agent — combining Application Signals, ' +
      'X-Ray traces, and OpenTelemetry spans in one place.\n\n' +
      '💡 Tip: Go to the Sessions tab to see all agent sessions (including canary health check ' +
      'sessions). Click on any session to view its full trace breakdown.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#/gen-ai-observability/agent-core/agents',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch-GenAI-Observability.html',
  },
  {
    name: 'Application Signals & Tracing',
    key: 'agenticai_traces',
    shortDescription: 'X-Ray traces, service map, and Application Signals',
    description:
      'X-Ray Traces capture end-to-end request flows through your agent runtime, showing ' +
      'each span from the initial invocation through model calls, tool executions, and responses.\n\n' +
      'The Service Map provides a visual topology of your agent and its dependencies, ' +
      'highlighting latency, error rates, and request counts between components.\n\n' +
      '💡 Tip: Invoke the agent a few times first, then explore traces to see the full ' +
      'span breakdown of each conversation turn.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#xray:traces/query',
    extraLinks: [
      {
        label: 'Service Map',
        urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#xray:service-map/map',
      },
      {
        label: 'Transaction Search',
        urlTemplate:
          'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:transaction-search',
      },
    ],
    docsUrl: 'https://docs.aws.amazon.com/xray/latest/devguide/aws-xray.html',
  },
  {
    name: 'Log Insights',
    key: 'agenticai_log_insights',
    shortDescription: 'agent log query and analysis',
    description:
      'CloudWatch Logs Insights provides an interactive query language for searching and analyzing ' +
      'agent runtime log data. It supports filtering, aggregation, and visualization of results.\n\n' +
      'This deployment includes multiple saved queries:\n' +
      '  • Runtime logs — errors, latency, tool usage, model I/O, conversations\n' +
      '  • Spans — token usage, latency/TTFT, tool calls, event loops, cache usage, failed spans, sessions\n\n' +
      'Select any saved query to run it against the agent log groups.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#logsV2:logs-insights',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AnalyzingLogData.html',
  },
  {
    name: 'Alarms',
    key: 'agenticai_alarms',
    shortDescription: 'agent metric threshold alerts',
    description:
      'CloudWatch Alarms monitor agent health and trigger alerts when thresholds are breached.\n\n' +
      'This deployment creates alarms covering: no invocations, high token usage, ' +
      'CPU utilization, memory utilization, ' +
      'canary failures, and canary latency.\n\n' +
      "Select 'In alarm' to view currently triggered alarms. Select any alarm name to review its " +
      'history, threshold graph, and linked actions.',
    urlTemplate:
      "https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#alarmsV2:?~(search~'AgenticAISampleApplication)",
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Alarms.html',
  },
  {
    name: 'Dashboard',
    key: 'agenticai_dashboard',
    shortDescription: 'agent metrics overview',
    description:
      'The AgenticAI Dashboard provides a consolidated view of agent performance, ' +
      'including invocation counts, token usage, latency, tool calls, session analytics, ' +
      'and alarm status.\n\n' +
      'Each widget is interactive. Select a metric line to drill down into details.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#dashboards:name=AgenticAI-Dashboard',
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Dashboards.html',
  },
  {
    name: 'Synthetic Canary',
    key: 'agenticai_canary',
    shortDescription: 'automated agent health checks',
    description:
      'CloudWatch Synthetics Canaries run automated health checks against your agent runtime ' +
      'on a recurring schedule. The canary invokes the agent with a test prompt every minute ' +
      'and verifies it returns a valid response.\n\n' +
      'This deployment creates a canary (agenticai-agent-health) using the syn-python-selenium-10.0 ' +
      'runtime (Python 3.11, Selenium 4.32, Chromium 145). It calls the agent via the boto3 ' +
      'invoke_agent_runtime API and tracks success rate and latency.\n\n' +
      'Two alarms are attached:\n' +
      '  • canary-failed — triggers when success rate drops below 100% (2 eval periods)\n' +
      '  • canary-high-latency — triggers when average duration exceeds 30s\n\n' +
      'Select the canary to view run history, screenshots, HAR files, and logs.\n' +
      'An S3 bucket is provisioned to store canary artifacts.',
    urlTemplate:
      'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#synthetics:canary/detail/agenticai-agent-health',
    extraLinks: [
      {
        label: 'All Canaries',
        urlTemplate: 'https://{region}.console.aws.amazon.com/cloudwatch/home?region={region}#synthetics:canary/list',
      },
    ],
    docsUrl: 'https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Canaries.html',
  },
  {
    name: 'Online Evaluation',
    key: 'agenticai_evaluation',
    shortDescription: 'continuous agent quality assessment',
    description:
      "Bedrock AgentCore Online Evaluation continuously monitors your agent's performance " +
      'by sampling live traffic and using LLM-as-a-judge to assess response quality.\n\n' +
      'This deployment configures an online evaluation with 100% sampling and three built-in ' +
      'evaluators: Helpfulness, Correctness, and Goal Success Rate.\n\n' +
      '⚠️  IMPORTANT: After deployment, you must go to the console and click "Enable" on the ' +
      'evaluation to activate it.\n\n' +
      'Once enabled, invoke the agent a few times and wait a few minutes for evaluation ' +
      'results to appear in the console.\n\n' +
      'Currently configured at 100% sampling rate — every agent session is evaluated. ' +
      'Check "View results" in the console to see per-session scores across all three evaluators.',
    urlTemplate: 'https://{region}.console.aws.amazon.com/bedrock-agentcore/evaluations?tab=evaluations',
    docsUrl: 'https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/evaluations.html',
  },
];

export const AGENTICAI_NOTIFICATION_ALARM_NAMES = [];
