import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as lambdaEventSources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as observabilityadmin from 'aws-cdk-lib/aws-observabilityadmin';

import { Construct, IConstruct } from 'constructs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { IndexedLogGroup, LambdaWithLogGroup, FifoQueueWithDlq, CloudTrailWithBucket } from './constructs/index.js';
import { createSecurityOpsSavedQueries } from './securityops/saved-queries.js';
import { createSecurityOpsAlarms } from './securityops/alarms.js';
import { createSecurityOpsDashboard } from './securityops/dashboard-widgets.js';
import { createSecurityOpsDevOpsAgentResources } from './securityops/devops-agent.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class SecurityOpsPrimaryStack extends cdk.Stack {
  // Infrastructure references for cross-task consumption
  public readonly vpc: ec2.Vpc;
  public readonly networkScannerSg: ec2.SecurityGroup;
  public readonly victimInstance: ec2.Instance;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Tag all resources in this stack with Project: SecurityOps
    cdk.Tags.of(this).add('Project', 'SecurityOps');

    // WARNING: forces RemovalPolicy.DESTROY on every resource (VPC, EC2,
    // CloudTrail, S3, logs, etc.) so `cdk destroy` leaves no residue.
    // Sample-stack only — DO NOT copy this Aspect into a production stack.
    cdk.Aspects.of(this).add(new SetRemovalPolicyDestroy());

    // ---- VPC with private subnets only (no public subnets, no NAT Gateways) ----
    this.vpc = new ec2.Vpc(this, 'SecurityOpsVpc', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: 'Private',
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24,
        },
      ],
    });

    // VPC Flow Logs to CloudWatch Logs
    const vpcFlowLogsConstruct = new IndexedLogGroup(this, 'VpcFlowLogsLogGroup', {
      logGroupName: '/securityops/vpc-flow-logs',
      retention: logs.RetentionDays.ONE_WEEK,
      fieldIndexDefinitions: {
        'src_endpoint.ip': { type: 'FACET' },
        'dst_endpoint.port': { type: 'FACET' },
        disposition: { type: 'FACET' },
        'connection_info.protocol_num': { type: 'FACET' },
        'src_endpoint.interface_uid': { type: 'FIELD_INDEX' },
      },
    });
    const vpcFlowLogsLogGroup = vpcFlowLogsConstruct.logGroup;

    this.vpc.addFlowLog('FlowLog', {
      destination: ec2.FlowLogDestination.toCloudWatchLogs(vpcFlowLogsLogGroup),
      trafficType: ec2.FlowLogTrafficType.ALL,
      logFormat: [
        // ---- v2 default fields ----
        ec2.LogFormat.VERSION,
        ec2.LogFormat.ACCOUNT_ID,
        ec2.LogFormat.INTERFACE_ID,
        ec2.LogFormat.SRC_ADDR,
        ec2.LogFormat.DST_ADDR,
        ec2.LogFormat.SRC_PORT,
        ec2.LogFormat.DST_PORT,
        ec2.LogFormat.PROTOCOL,
        ec2.LogFormat.PACKETS,
        ec2.LogFormat.BYTES,
        ec2.LogFormat.START_TIMESTAMP,
        ec2.LogFormat.END_TIMESTAMP,
        ec2.LogFormat.ACTION,
        ec2.LogFormat.LOG_STATUS,
        // ---- extended fields for TCP analysis ----
        ec2.LogFormat.TCP_FLAGS,
        ec2.LogFormat.INSTANCE_ID,
        ec2.LogFormat.SUBNET_ID,
        ec2.LogFormat.VPC_ID,
        ec2.LogFormat.FLOW_DIRECTION,
        ec2.LogFormat.PKT_SRC_ADDR,
        ec2.LogFormat.PKT_DST_ADDR,
      ],
    });

    // ---- Security Groups ----
    this.networkScannerSg = new ec2.SecurityGroup(this, 'NetworkScannerSg', {
      vpc: this.vpc,
      description: 'Security group for Network Scanner Lambda',
      allowAllOutbound: false,
    });

    const victimSg = new ec2.SecurityGroup(this, 'VictimSg', {
      vpc: this.vpc,
      description: 'Security group for Victim Instance - inbound from Network Scanner only',
      allowAllOutbound: false,
    });
    victimSg.addIngressRule(this.networkScannerSg, ec2.Port.tcp(80), 'Allow HTTP from Network Scanner');
    victimSg.addIngressRule(this.networkScannerSg, ec2.Port.tcp(8443), 'Allow Admin API from Network Scanner');
    this.networkScannerSg.addEgressRule(
      victimSg,
      ec2.Port.tcpRange(1, 8443),
      'Allow scanner to reach victim on simulation ports only',
    );
    victimSg.addIngressRule(
      ec2.Peer.ipv4(this.vpc.isolatedSubnets[0].ipv4CidrBlock),
      ec2.Port.tcp(80),
      'Allow HTTP from Network Synthetic Monitor probe',
    );

    // ---- Victim Instance (t3.micro, private subnet, no public IP) ----
    this.victimInstance = new ec2.Instance(this, 'VictimInstance', {
      vpc: this.vpc,
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T3, ec2.InstanceSize.MICRO),
      machineImage: ec2.MachineImage.latestAmazonLinux2023(),
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroup: victimSg,
      associatePublicIpAddress: false,
      requireImdsv2: true,
    });

    // Run two application services so baseline scans produce realistic
    // multi-packet TCP flows with data exchange in VPC flow logs.
    //   Port   80 — Product Catalog API  (static JSON over HTTP)
    //   Port 8443 — Internal Admin API   (health checks, metrics)
    this.victimInstance.addUserData(
      '#!/bin/bash',
      // --- Product Catalog API on port 80 ---
      'mkdir -p /srv/catalog/api/v1/products',
      'echo \'{"products":[{"id":"PRD-1024","name":"Wireless Keyboard","category":"electronics","price":49.99,"currency":"USD","in_stock":true},{"id":"PRD-1025","name":"USB-C Hub","category":"electronics","price":34.95,"currency":"USD","in_stock":true}],"page":1,"total":2}\' > /srv/catalog/api/v1/products/index.html',
      'cd /srv/catalog && nohup python3 -m http.server 80 > /dev/null 2>&1 &',
      // --- Internal Admin API on port 8443 ---
      'mkdir -p /srv/admin/internal/health',
      'echo \'{"service":"catalog-admin","version":"2.7.1","status":"healthy","uptime_seconds":0,"checks":{"database":"connected","cache":"warm","queue":"draining"}}\' > /srv/admin/internal/health/index.html',
      'cd /srv/admin && nohup python3 -m http.server 8443 > /dev/null 2>&1 &',
    );

    // ---- Log Groups ----
    const securityCode = lambda.Code.fromAsset(path.join(__dirname, '..', 'app', 'security'));

    const cfnResponseLayer = new lambda.LayerVersion(this, 'CfnResponseLayer', {
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'app', 'shared')),
      compatibleRuntimes: [lambda.Runtime.PYTHON_3_14],
      description: 'Shared cfnresponse helper for Custom Resource Lambdas',
    });

    // ---- Lambda Functions ----
    const networkScannerConstruct = new LambdaWithLogGroup(this, 'NetworkScanner', {
      functionName: 'securityops-network-scanner',
      handler: 'network_scanner.handler',
      code: securityCode,
      logGroupName: '/securityops/network-scanner',
      fieldIndexDefinitions: {
        action: { type: 'FACET' },
        level: { type: 'FACET' },
        target_ip: { type: 'FIELD_INDEX' },
      },
      timeout: cdk.Duration.minutes(2),
      vpc: this.vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [this.networkScannerSg],
      // Trusted victim IP for SSRF validation — scanner rejects any other target
      environment: { EXPECTED_VICTIM_IP: this.victimInstance.instancePrivateIp },
    });
    const networkScanner = networkScannerConstruct.lambdaFunction;
    const networkScannerLogGroup = networkScannerConstruct.logGroup;

    const apiCallerConstruct = new LambdaWithLogGroup(this, 'ApiCaller', {
      functionName: 'securityops-api-caller',
      handler: 'api_caller.handler',
      code: securityCode,
      logGroupName: '/securityops/api-caller',
      fieldIndexDefinitions: {
        action: { type: 'FACET' },
        level: { type: 'FACET' },
        service: { type: 'FACET' },
      },
      timeout: cdk.Duration.minutes(2),
    });
    const apiCaller = apiCallerConstruct.lambdaFunction;
    const apiCallerLogGroup = apiCallerConstruct.logGroup;

    // Explicit deny: prevent dangerous actions from ever succeeding,
    // even if allow policies are accidentally added to this role.
    apiCaller.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.DENY,
        actions: [
          'iam:CreateUser',
          'iam:AttachUserPolicy',
          'ec2:CreateSecurityGroup',
          'logs:DeleteLogGroup',
          'cloudtrail:StopLogging',
          'cloudtrail:DeleteTrail',
        ],
        resources: ['*'],
      }),
    );

    const orchestratorConstruct = new LambdaWithLogGroup(this, 'Orchestrator', {
      functionName: 'securityops-orchestrator',
      handler: 'orchestrator.handler',
      code: securityCode,
      logGroupName: '/securityops/orchestrator',
      timeout: cdk.Duration.minutes(5),
      reservedConcurrentExecutions: 2,
      environment: {
        NETWORK_SCANNER_ARN: networkScanner.functionArn,
        API_CALLER_ARN: apiCaller.functionArn,
        VICTIM_IP: this.victimInstance.instancePrivateIp,
      },
    });
    const orchestrator = orchestratorConstruct.lambdaFunction;

    // ---- CloudTrail ----
    const cloudTrailConstruct = new CloudTrailWithBucket(this, 'CloudTrail', {
      trailName: `securityops-trail-${this.region}`,
      bucketName: `securityops-cloudtrail-${this.account}-${this.region}`,
      logGroupName: '/securityops/cloudtrail',
      fieldIndexDefinitions: {
        'api.operation': { type: 'FACET' },
        'api.service.name': { type: 'FACET' },
        status: { type: 'FACET' },
        activity_name: { type: 'FACET' },
        'actor.user.uid': { type: 'FIELD_INDEX' },
      },
    });
    const cloudTrailLogGroup = cloudTrailConstruct.logGroup;

    // ---- SQS FIFO Queue for Scenario Sequencing ----
    const phaseQueueConstruct = new FifoQueueWithDlq(this, 'PhaseQueue', {
      queueNamePrefix: 'securityops-phase-execution',
      visibilityTimeout: cdk.Duration.minutes(6),
    });
    const phaseQueue = phaseQueueConstruct.queue;

    // Wire Orchestrator as SQS event source with batch size 1
    orchestrator.addEventSource(
      new lambdaEventSources.SqsEventSource(phaseQueue, {
        batchSize: 1,
      }),
    );

    // Pass Phase Queue URL to Orchestrator for re-queuing next phase
    orchestrator.addEnvironment('PHASE_QUEUE_URL', phaseQueue.queueUrl);

    // ---- Scenario Loader Custom Resource ----
    const scenarioLoaderFn = new lambda.Function(this, 'ScenarioLoaderFn', {
      functionName: 'securityops-scenario-loader',
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'scenario_loader.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'app', 'security')),
      timeout: cdk.Duration.minutes(5),
    });

    const scenarioLoaderProvider = new cr.Provider(this, 'ScenarioLoaderProvider', {
      onEventHandler: scenarioLoaderFn,
    });

    new cdk.CustomResource(this, 'ScenarioLoader', {
      serviceToken: scenarioLoaderProvider.serviceToken,
      properties: {
        QueueUrl: phaseQueue.queueUrl,
      },
    });

    // ---- IAM Permissions  ----

    // Orchestrator: invoke local executor Lambdas
    networkScanner.grantInvoke(orchestrator);
    apiCaller.grantInvoke(orchestrator);

    // Orchestrator: SQS SendMessage permission for re-queuing next phase
    phaseQueue.grantSendMessages(orchestrator);

    // Scenario Loader: SQS SendMessage permission
    phaseQueue.grantSendMessages(scenarioLoaderFn);

    // CloudFormation doesn't support RecursionConfig natively, so we use a
    // custom resource to call putFunctionRecursionConfig via the AWS SDK.
    const allowRecursiveLoop = new cr.AwsCustomResource(this, 'AllowRecursiveLoop', {
      onCreate: {
        service: 'Lambda',
        action: 'putFunctionRecursionConfig',
        parameters: {
          FunctionName: orchestrator.functionName,
          RecursiveLoop: 'Allow',
        },
        physicalResourceId: cr.PhysicalResourceId.of('securityops-allow-recursive-loop'),
      },
      onUpdate: {
        service: 'Lambda',
        action: 'putFunctionRecursionConfig',
        parameters: {
          FunctionName: orchestrator.functionName,
          RecursiveLoop: 'Allow',
        },
        physicalResourceId: cr.PhysicalResourceId.of('securityops-allow-recursive-loop'),
      },
      policy: cr.AwsCustomResourcePolicy.fromStatements([
        new iam.PolicyStatement({
          actions: ['lambda:PutFunctionRecursionConfig'],
          resources: [orchestrator.functionArn],
        }),
      ]),
    });
    allowRecursiveLoop.node.addDependency(orchestrator);

    // ---- CfnOutputs ----
    new cdk.CfnOutput(this, 'PhaseQueueUrl', {
      value: phaseQueue.queueUrl,
      description: 'URL of the SecurityOps phase execution FIFO queue',
    });

    // ---- Telemetry Pipelines ----
    // Role must trust logs.amazonaws.com (matching console-created CloudWatch Pipelines roles)
    const telemetryPipelineRole = new iam.Role(this, 'TelemetryPipelineRole', {
      assumedBy: new iam.ServicePrincipal('logs.amazonaws.com', {
        conditions: {
          StringEquals: {
            'aws:SourceAccount': this.account,
          },
          ArnLike: {
            'aws:SourceArn': `arn:aws:logs:${this.region}:${this.account}:*`,
          },
        },
      }),
      description: 'IAM role for CloudWatch Telemetry Pipelines in primary region',
    });
    telemetryPipelineRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:processWithPipeline'],
        resources: [`arn:aws:logs:${this.region}:${this.account}:log-group:*`],
        conditions: {
          StringEquals: {
            'aws:ResourceAccount': this.account,
          },
        },
      }),
    );

    const ctPipeline = new observabilityadmin.CfnTelemetryPipelines(this, 'CloudTrailTelemetryPipeline', {
      configuration: {
        body: `pipeline:
  source:
    cloudwatch_logs:
      log_event_metadata:
        data_source_name: "aws_cloudtrail"
        data_source_type: "management"
      aws:
        sts_role_arn: "${telemetryPipelineRole.roleArn}"
  processor:
    - ocsf:
        version: "1.5"
        mapping_version: "1.5.0"
        schema:
          cloud_trail:
  sink:
    - cloudwatch_logs:
        log_group: "@original"`,
      },
      name: 'securityops-cloudtrail',
      tags: [{ key: 'Project', value: 'SecurityOps' }],
    });

    const vpcPipeline = new observabilityadmin.CfnTelemetryPipelines(this, 'VpcFlowLogsTelemetryPipeline', {
      configuration: {
        body: `pipeline:
  source:
    cloudwatch_logs:
      log_event_metadata:
        data_source_name: "amazon_vpc"
        data_source_type: "flow"
      aws:
        sts_role_arn: "${telemetryPipelineRole.roleArn}"
  processor:
    - ocsf:
        version: "1.5"
        mapping_version: "1.5.0"
        schema:
          vpc_flow:
  sink:
    - cloudwatch_logs:
        log_group: "@original"`,
      },
      name: 'securityops-vpc',
      tags: [{ key: 'Project', value: 'SecurityOps' }],
    });

    // ---- S3 Table Integration ----
    const s3TableIntegrationRole = new iam.Role(this, 'S3TableIntegrationRole', {
      assumedBy: new iam.ServicePrincipal('logs.amazonaws.com', {
        conditions: {
          StringEquals: {
            'aws:SourceAccount': this.account,
          },
          ArnLike: {
            'aws:SourceArn': `arn:aws:logs:${this.region}:${this.account}:*`,
          },
        },
      }),
      description: 'IAM role for S3 Table Integration in primary region',
    });
    s3TableIntegrationRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['logs:integrateWithS3Table'],
        resources: [`arn:aws:logs:${this.region}:${this.account}:log-group:*`],
        conditions: {
          StringEquals: {
            'aws:ResourceAccount': this.account,
          },
        },
      }),
    );

    const s3TableIntegration = new observabilityadmin.CfnS3TableIntegration(this, 'CloudTrailS3TableIntegration', {
      encryption: {
        sseAlgorithm: 'AES256',
      },
      roleArn: s3TableIntegrationRole.roleArn,
      logSources: [
        { name: 'aws_cloudtrail', type: 'management' },
        { name: 'amazon_vpc', type: 'flow' },
      ],
      tags: [{ key: 'Project', value: 'SecurityOps' }],
    });

    // Ensure pipelines register data sources before S3 Table Integration associates them
    s3TableIntegration.addDependency(ctPipeline);
    s3TableIntegration.addDependency(vpcPipeline);

    // ---- Metric Filters & Alarms ----
    // See lib/securityops/alarms.ts
    const alarms = createSecurityOpsAlarms(this, {
      vpcFlowLogsLogGroup,
      cloudTrailLogGroup,
      orchestratorLogGroup: orchestrator.logGroup!,
      networkScannerLogGroup,
    });

    // ---- Log Insights Query Definitions ----
    // See lib/securityops/saved-queries.ts for all 14 query definitions
    createSecurityOpsSavedQueries(this, { vpcFlowLogsLogGroup, cloudTrailLogGroup });

    // ---- CloudWatch Dashboard ----
    // See lib/securityops/dashboard-widgets.ts
    createSecurityOpsDashboard(this, {
      portScanAlarm: alarms.portScanAlarm,
      iamEscalationAlarm: alarms.iamEscalationAlarm,
      cleanupAlarm: alarms.cleanupAlarm,
      orchestratorErrorAlarm: alarms.orchestratorErrorAlarm,
      vpcRejectAlarm: alarms.vpcRejectAlarm,
      baselineGapAlarm: alarms.baselineGapAlarm,
      portScanMetricFilter: alarms.portScanMetricFilter,
      iamEscalationMetricFilter: alarms.iamEscalationMetricFilter,
      cleanupMetricFilter: alarms.cleanupMetricFilter,
      scanBytesMetricFilter: alarms.scanBytesMetricFilter,
      phaseExecutionMetricFilter: alarms.phaseExecutionMetricFilter,
      injectedPhaseMetricFilter: alarms.injectedPhaseMetricFilter,
      vpcRejectMetricFilter: alarms.vpcRejectMetricFilter,
      networkScanner,
      apiCaller,
      orchestrator,
      orchestratorLogGroup: orchestrator.logGroup!,
      vpcFlowLogsLogGroup,
      cloudTrailLogGroup,
    });

    // ---- Network Synthetic Monitor ----
    // Lambda-backed custom resource for Network Monitor lifecycle management
    const networkMonitorName = 'SecurityOps-NetworkMonitor-v2';
    const subnetArn = `arn:aws:ec2:${this.region}:${this.account}:subnet/${this.vpc.isolatedSubnets[0].subnetId}`;

    const networkMonitorHandler = new lambda.Function(this, 'NetworkMonitorHandler', {
      functionName: 'securityops-network-monitor-lifecycle',
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'network_monitor.handler',
      timeout: cdk.Duration.minutes(15),
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'app', 'security')),
      layers: [cfnResponseLayer],
    });
    const networkMonitorArn = `arn:aws:networkmonitor:${this.region}:${this.account}:monitor/${networkMonitorName}`;
    const networkMonitorProbeArn = `arn:aws:networkmonitor:${this.region}:${this.account}:probe/*`;
    // ListMonitors does not support resource-level permissions
    networkMonitorHandler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['networkmonitor:ListMonitors'],
        resources: ['*'],
      }),
    );
    networkMonitorHandler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          'networkmonitor:CreateMonitor',
          'networkmonitor:GetMonitor',
          'networkmonitor:DeleteMonitor',
          'networkmonitor:TagResource',
          'networkmonitor:UntagResource',
        ],
        resources: [networkMonitorArn, networkMonitorProbeArn],
      }),
    );
    // Probe IDs are system-generated; scoped to all probes in this account
    networkMonitorHandler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['networkmonitor:CreateProbe', 'networkmonitor:DeleteProbe', 'networkmonitor:GetProbe'],
        resources: [networkMonitorProbeArn],
      }),
    );
    // Remaining EC2 actions (Describe, Delete, Modify, Authorize, Revoke) are handled
    // by the NetworkMonitor service-linked role (CloudWatchNetworkMonitorServiceRolePolicy).
    // Only Create actions are needed on the Lambda role for initial probe setup.
    networkMonitorHandler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          'ec2:CreateNetworkInterface',
          'ec2:CreateSecurityGroup',
          'ec2:CreateTags',
          'ec2:AuthorizeSecurityGroupIngress',
        ],
        resources: [
          `arn:aws:ec2:${this.region}:${this.account}:network-interface/*`,
          `arn:aws:ec2:${this.region}:${this.account}:security-group/*`,
          `arn:aws:ec2:${this.region}:${this.account}:subnet/*`,
          `arn:aws:ec2:${this.region}:${this.account}:vpc/${this.vpc.vpcId}`,
        ],
      }),
    );
    networkMonitorHandler.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['iam:CreateServiceLinkedRole'],
        resources: ['arn:aws:iam::*:role/aws-service-role/networkmonitor.amazonaws.com/*'],
        conditions: {
          StringLike: {
            'iam:AWSServiceName': 'networkmonitor.amazonaws.com',
          },
        },
      }),
    );

    const networkMonitorProvider = new cr.Provider(this, 'NetworkMonitorProvider', {
      onEventHandler: networkMonitorHandler,
    });

    new cdk.CustomResource(this, 'NetworkMonitorResource', {
      serviceToken: networkMonitorProvider.serviceToken,
      properties: {
        MonitorName: networkMonitorName,
        SubnetArn: subnetArn,
        Destination: this.victimInstance.instancePrivateIp,
        DestinationPort: '80',
      },
    });

    new cdk.CfnOutput(this, 'NetworkMonitorName', {
      value: networkMonitorName,
      description: 'Network Synthetic Monitor name for SecurityOps VPC probe monitoring',
    });

    // ── DevOps Agent Integration ──
    createSecurityOpsDevOpsAgentResources(this, { securityCode, cfnResponseLayer });

    // ── Stack Cleanup Custom Resource ──

    // Explicit log group for the cleanup Lambda itself.
    // CDK manages it with DESTROY so CloudFormation deletes it
    // after the Lambda function is removed — no orphan left behind.
    const cleanupLambdaLogGroup = new logs.LogGroup(this, 'CleanupLambdaLogGroup', {
      logGroupName: '/aws/lambda/securityops-stack-cleanup',
      retention: logs.RetentionDays.ONE_DAY,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const stackCleanupLambda = new lambda.Function(this, 'StackCleanupLambda', {
      functionName: 'securityops-stack-cleanup',
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: 'stack_cleanup.handler',
      timeout: cdk.Duration.minutes(14),
      logGroup: cleanupLambdaLogGroup,
      loggingFormat: lambda.LoggingFormat.JSON,
      systemLogLevelV2: lambda.SystemLogLevel.WARN,
      code: lambda.Code.fromAsset(path.join(__dirname, '..', 'app', 'security')),
      layers: [cfnResponseLayer],
    });

    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['logs:DeleteLogGroup', 'logs:DescribeLogGroups'],
        resources: [
          `arn:aws:logs:${this.region}:${this.account}:log-group:/securityops/*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/securityops-*`,
          `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/SecurityOpsSampleApplica*`,
        ],
      }),
    );

    // DescribeLogGroups does not support resource-level permissions
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['logs:DescribeLogGroups'],
        resources: ['*'],
      }),
    );

    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['sqs:PurgeQueue'],
        resources: [phaseQueue.queueArn],
      }),
    );

    // ListEventSourceMappings does not support resource-level permissions
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['lambda:ListEventSourceMappings'],
        resources: ['*'],
      }),
    );
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['lambda:UpdateEventSourceMapping'],
        resources: [`arn:aws:lambda:${this.region}:${this.account}:event-source-mapping:*`],
        conditions: {
          StringEquals: {
            'lambda:FunctionArn': [orchestrator.functionArn],
          },
        },
      }),
    );
    stackCleanupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['lambda:GetFunction', 'lambda:PutFunctionConcurrency'],
        resources: [orchestrator.functionArn, networkScanner.functionArn, apiCaller.functionArn],
      }),
    );

    const stackCleanup = new cdk.CustomResource(this, 'StackCleanup', {
      serviceToken: stackCleanupLambda.functionArn,
      properties: {
        QueueUrl: phaseQueue.queueUrl,
        OrchestratorFunctionName: orchestrator.functionName,
      },
    });

    // Same pattern: cleanup CR depends on log groups → deleted first during teardown
    stackCleanup.node.addDependency(vpcFlowLogsLogGroup);
    stackCleanup.node.addDependency(networkScannerLogGroup);
    stackCleanup.node.addDependency(apiCallerLogGroup);
    stackCleanup.node.addDependency(cloudTrailLogGroup);
    stackCleanup.node.addDependency(cleanupLambdaLogGroup);
  }
}

/**
 * CDK Aspect that sets RemovalPolicy.DESTROY on every CfnResource in the stack.
 *
 * WARNING — sample-stack only. DO NOT copy this Aspect into production code.
 * It overrides CDK's safe defaults for stateful resources (VPC, EC2 instances,
 * CloudTrail, S3 buckets, log groups, secrets, etc.) so that `cdk destroy`
 * deletes everything without prompting. In a real workload this would cause
 * unrecoverable data loss. 
 */
class SetRemovalPolicyDestroy implements cdk.IAspect {
  public visit(node: IConstruct): void {
    if (node instanceof cdk.CfnResource) {
      node.applyRemovalPolicy(cdk.RemovalPolicy.DESTROY);
    }
  }
}
