export function generateCfnLink(region: string, stackName: string): string {
  return `https://${region}.console.aws.amazon.com/cloudformation/home?region=${region}#/stacks?filteringText=${stackName}`;
}

export function getFriendlyLabel(resourceType: string, logicalId: string): string {
  const map: Record<string, string> = {
    'AWS::Logs::LogGroup': 'Log Group',
    'AWS::CloudWatch::Dashboard': 'Dashboard',
    'AWS::CloudWatch::Alarm': 'Alarm',
    'AWS::CloudWatch::CompositeAlarm': 'Alarm',
    'AWS::CloudWatch::InsightRule': 'Contributor Insight',
    'AWS::SQS::Queue': 'SQS queue',
    'AWS::CloudTrail::Trail': 'CloudTrail',
    'AWS::S3::Bucket': 'S3 bucket',
    'AWS::IAM::Role': 'IAM role',
    'AWS::IAM::Policy': 'IAM role',
    'AWS::Lambda::EventSourceMapping': 'Event source',
    'AWS::Logs::QueryDefinition': 'Saved query',
  };
  if (map[resourceType]) return map[resourceType];
  if (resourceType === 'AWS::Lambda::Function') return `Lambda: ${logicalId}`;
  if (resourceType.startsWith('Custom::')) return 'Custom resource';
  if (resourceType === 'AWS::CDK::Metadata') return '';
  return logicalId;
}
