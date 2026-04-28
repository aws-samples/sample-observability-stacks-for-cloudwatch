import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';

export interface SecurityOpsSavedQueriesProps {
  readonly vpcFlowLogsLogGroup: logs.ILogGroup;
  readonly cloudTrailLogGroup: logs.ILogGroup;
}

export function createSecurityOpsSavedQueries(scope: Construct, props: SecurityOpsSavedQueriesProps): void {
  // Organized into 3 categories that appear as subfolders in the CloudWatch console:
  //   SecurityOps/VPC Flow Logs/  — 7 queries for network traffic analysis
  //   SecurityOps/CloudTrail/     — 7 queries for API activity and audit analysis

  // ── VPC Flow Logs ──

  // Rejected connections (potential scan traffic)
  new logs.QueryDefinition(scope, 'QueryRejectedFlows', {
    queryDefinitionName: 'SecurityOps/VPC Flow Logs/RejectedFlows',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'src_endpoint.ip',
        'dst_endpoint.ip',
        'dst_endpoint.port',
        'disposition',
        'traffic.packets',
        'traffic.bytes',
        'src_endpoint.interface_uid',
      ],
      filterStatements: ['disposition = "Blocked"'],
      sort: '@timestamp desc',
      limit: 500,
    }),
    logGroups: [props.vpcFlowLogsLogGroup],
  });

  // TCP traffic analysis (OCSF format)
  new logs.QueryDefinition(scope, 'QueryVpcTcpFlags', {
    queryDefinitionName: 'SecurityOps/VPC Flow Logs/TcpTraffic',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'src_endpoint.ip',
        'dst_endpoint.ip',
        'src_endpoint.port',
        'dst_endpoint.port',
        'connection_info.protocol_num',
        'traffic.packets',
        'traffic.bytes',
        'disposition',
        'src_endpoint.interface_uid',
      ],
      filterStatements: ['connection_info.protocol_num = 6', 'status_code = "OK"'],
      sort: '@timestamp desc',
      limit: 200,
    }),
    logGroups: [props.vpcFlowLogsLogGroup],
  });

  // Single-packet probes (recon detection via low packet count)
  new logs.QueryDefinition(scope, 'QueryVpcSynOnlyProbes', {
    queryDefinitionName: 'SecurityOps/VPC Flow Logs/SinglePacketProbes',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'src_endpoint.ip',
        'dst_endpoint.ip',
        'dst_endpoint.port',
        'traffic.packets',
        'traffic.bytes',
        'disposition',
        'src_endpoint.interface_uid',
      ],
      filterStatements: [
        'connection_info.protocol_num = 6',
        'traffic.packets <= 2',
        'dst_endpoint.port not in [80, 8443]',
      ],
      sort: '@timestamp desc',
      limit: 200,
    }),
    logGroups: [props.vpcFlowLogsLogGroup],
  });

  // Recon port scan isolation (exclude baseline service ports)
  new logs.QueryDefinition(scope, 'QueryVpcReconPortScan', {
    queryDefinitionName: 'SecurityOps/VPC Flow Logs/ReconPortScan',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'src_endpoint.ip',
        'dst_endpoint.ip',
        'dst_endpoint.intermediate_ips.0',
        'dst_endpoint.port',
        'traffic.packets',
        'traffic.bytes',
        'disposition',
        'src_endpoint.interface_uid',
      ],
      filterStatements: [
        'connection_info.protocol_num = 6',
        'dst_endpoint.port not in [80, 8443]',
        'disposition = "Blocked"',
        'src_endpoint.port not in [80, 8443]',
      ],
      sort: '@timestamp desc',
      limit: 10000,
    }),
    logGroups: [props.vpcFlowLogsLogGroup],
  });

  // Baseline request/response pairing on service ports
  new logs.QueryDefinition(scope, 'QueryVpcBaselinePairs', {
    queryDefinitionName: 'SecurityOps/VPC Flow Logs/BaselinePairs',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'src_endpoint.ip',
        'dst_endpoint.ip',
        'src_endpoint.port',
        'dst_endpoint.port',
        'traffic.packets',
        'traffic.bytes',
        'disposition',
      ],
      filterStatements: [
        'dst_endpoint.port in [80, 8443] or src_endpoint.port in [80, 8443]',
        'disposition = "Allowed"',
        'connection_info.protocol_num = 6',
      ],
      sort: '@timestamp desc',
      limit: 100,
    }),
    logGroups: [props.vpcFlowLogsLogGroup],
  });

  // Byte transfer stats by source/destination IP pair
  new logs.QueryDefinition(scope, 'QueryVpcByteTransferStats', {
    queryDefinitionName: 'SecurityOps/VPC Flow Logs/ByteTransferStats',
    queryString: new logs.QueryString({
      filterStatements: ['connection_info.protocol_num = 6', 'status_code = "OK"'],
      statsStatements: [
        'avg(traffic.bytes) as avgBytes, min(traffic.bytes) as minBytes, max(traffic.bytes) as maxBytes by src_endpoint.ip, dst_endpoint.ip',
      ],
      sort: 'avgBytes desc',
      limit: 25,
    }),
    logGroups: [props.vpcFlowLogsLogGroup],
  });

  // Top source IPs by rejected request count (scanner identification)
  new logs.QueryDefinition(scope, 'QueryVpcTopRejectedSources', {
    queryDefinitionName: 'SecurityOps/VPC Flow Logs/TopRejectedSources',
    queryString: new logs.QueryString({
      fields: ['src_endpoint.ip'],
      filterStatements: ['disposition = "Blocked"', 'connection_info.protocol_num = 6'],
      parseStatements: [
        'stats count(*) as rejectedCount, count_distinct(dst_endpoint.port) as uniquePorts, min(@timestamp) as firstSeen, max(@timestamp) as lastSeen by src_endpoint.ip',
      ],
      sort: 'rejectedCount desc',
      limit: 20,
    }),
    logGroups: [props.vpcFlowLogsLogGroup],
  });

  // ── CloudTrail ──

  // IAM write actions (privilege escalation detection)
  new logs.QueryDefinition(scope, 'QueryCloudTrailIamWrites', {
    queryDefinitionName: 'SecurityOps/CloudTrail/IamWriteActions',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'api.operation',
        'actor.user.uid',
        'src_endpoint.ip',
        'src_endpoint.domain',
        'status',
        'activity_name',
        'api.response.error',
        'api.response.message',
      ],
      filterStatements: [
        'api.service.name = "iam.amazonaws.com"',
        'api.operation in ["CreateUser", "AttachUserPolicy", "CreateAccessKey", "PutUserPolicy", "DeleteUser", "DetachUserPolicy"]',
      ],
      sort: '@timestamp desc',
      limit: 100,
    }),
    logGroups: [props.cloudTrailLogGroup],
  });

  // Security group modifications
  new logs.QueryDefinition(scope, 'QueryCloudTrailSgChanges', {
    queryDefinitionName: 'SecurityOps/CloudTrail/SecurityGroupChanges',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'api.operation',
        'actor.user.uid',
        'src_endpoint.ip',
        'status',
        'activity_name',
        'api.response.error',
        'api.response.message',
      ],
      filterStatements: [
        'api.service.name = "ec2.amazonaws.com"',
        'api.operation in ["CreateSecurityGroup", "AuthorizeSecurityGroupIngress", "AuthorizeSecurityGroupEgress", "RevokeSecurityGroupIngress", "DeleteSecurityGroup"]',
      ],
      sort: '@timestamp desc',
      limit: 100,
    }),
    logGroups: [props.cloudTrailLogGroup],
  });

  // Anti-forensics (log deletion, trail tampering)
  new logs.QueryDefinition(scope, 'QueryCloudTrailAntiForensics', {
    queryDefinitionName: 'SecurityOps/CloudTrail/AntiForensics',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'api.operation',
        'api.service.name',
        'actor.user.uid',
        'src_endpoint.ip',
        'src_endpoint.domain',
        'status',
        'api.response.error',
        'api.response.message',
      ],
      filterStatements: [
        'api.operation in ["DeleteLogGroup", "DeleteLogStream", "StopLogging", "DeleteTrail", "UpdateTrail", "PutEventSelectors"]',
      ],
      sort: '@timestamp desc',
      limit: 100,
    }),
    logGroups: [props.cloudTrailLogGroup],
  });

  // Error summary (failed API calls, excluding routine STS AssumeRole)
  new logs.QueryDefinition(scope, 'QueryCloudTrailErrors', {
    queryDefinitionName: 'SecurityOps/CloudTrail/ErrorSummary',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'api.operation',
        'api.service.name',
        'status',
        'api.response.error',
        'api.response.message',
        'actor.user.uid',
      ],
      filterStatements: ['status != "Success"', 'api.operation != "AssumeRole"'],
      sort: '@timestamp desc',
      limit: 100,
    }),
    logGroups: [props.cloudTrailLogGroup],
  });

  // All API activity by the SecurityOps API Caller Lambda
  new logs.QueryDefinition(scope, 'QueryCloudTrailApiCallerActivity', {
    queryDefinitionName: 'SecurityOps/CloudTrail/ApiCallerActivity',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'api.operation',
        'api.service.name',
        'activity_name',
        'status',
        'src_endpoint.ip',
        'api.response.error',
        'api.response.message',
      ],
      filterStatements: ['actor.user.uid_alt like /securityops-api-caller/'],
      sort: '@timestamp desc',
      limit: 200,
    }),
    logGroups: [props.cloudTrailLogGroup],
  });

  // Write/create/delete activity (non-read operations)
  new logs.QueryDefinition(scope, 'QueryCloudTrailWriteOps', {
    queryDefinitionName: 'SecurityOps/CloudTrail/WriteOperations',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'api.operation',
        'api.service.name',
        'actor.user.uid',
        'activity_name',
        'status',
        'src_endpoint.ip',
        'api.response.error',
        'api.response.message',
      ],
      filterStatements: ['activity_name in ["Create", "Update", "Delete"]'],
      sort: '@timestamp desc',
      limit: 200,
    }),
    logGroups: [props.cloudTrailLogGroup],
  });

  // Escalation activity — IAM and EC2 mutations by the API Caller Lambda (OCSF)
  new logs.QueryDefinition(scope, 'QueryCloudTrailEscalationActivity', {
    queryDefinitionName: 'SecurityOps/CloudTrail/EscalationActivity',
    queryString: new logs.QueryString({
      fields: [
        '@timestamp',
        'api.operation',
        'api.service.name',
        'actor.user.uid_alt',
        'status',
        'api.response.error',
        'api.response.message',
      ],
      filterStatements: [
        'actor.user.uid_alt like /securityops-api-caller/',
        'api.operation in ["CreateUser", "AttachUserPolicy", "CreateAccessKey", "PutUserPolicy", "CreateSecurityGroup", "AuthorizeSecurityGroupIngress"]',
      ],
      sort: '@timestamp desc',
      limit: 100,
    }),
    logGroups: [props.cloudTrailLogGroup],
  });
}
