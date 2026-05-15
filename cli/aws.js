/**
 * AWS CLI and CDK wrapper functions using child_process.
 */

import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { CDK_STACK_NAME, SECURITY_CDK_STACK_NAME, AGENTICAI_CDK_STACK_NAME } from './constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

// On Windows with shell: true, paths/JSON with spaces or special chars need quoting.
// For JSON strings, inner double quotes must be escaped for cmd.exe.
const quote = (s) => {
  if (process.platform !== 'win32') return s;
  // Escape inner double quotes for cmd.exe, then wrap in double quotes
  return `"${s.replace(/"/g, '\\"')}"`;
};

function run(args, opts = {}) {
  try {
    const [cmd, ...cmdArgs] = args;
    const result = execFileSync(cmd, cmdArgs, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
      ...(process.platform === 'win32' ? { shell: true } : {}),
      ...opts,
    });
    return { ok: true, stdout: result.trim() };
  } catch (e) {
    return { ok: false, stdout: (e.stdout || '').trim(), stderr: (e.stderr || '').trim() };
  }
}

export function detectRegion() {
  const r = run(['aws', 'configure', 'get', 'region']);
  return r.ok && r.stdout ? r.stdout : null;
}

export function ensureCdkBootstrap(region) {
  const r = run([
    'aws',
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    'CDKToolkit',
    '--query',
    'Stacks[0].StackStatus',
    '--output',
    'text',
    '--region',
    region,
  ]);
  const status = r.stdout;

  if (r.ok && ['CREATE_COMPLETE', 'UPDATE_COMPLETE'].includes(status)) {
    return [true, 'CDK already bootstrapped'];
  }

  if (['ROLLBACK_COMPLETE', 'DELETE_FAILED'].includes(status)) {
    run(['aws', 'cloudformation', 'delete-stack', '--stack-name', 'CDKToolkit', '--region', region]);
    run(['aws', 'cloudformation', 'wait', 'stack-delete-complete', '--stack-name', 'CDKToolkit', '--region', region]);
  }

  // Bootstrap CDK
  const acctR = run([
    'aws',
    'sts',
    'get-caller-identity',
    '--query',
    'Account',
    '--output',
    'text',
    '--region',
    region,
  ]);
  const accountId = acctR.stdout;
  if (!accountId || !acctR.ok) return [false, 'Could not determine AWS account ID'];

  const env = { ...process.env, CDK_DEFAULT_REGION: region, AWS_DEFAULT_REGION: region, AWS_REGION: region };
  const br = run(['npx', 'cdk', 'bootstrap', `aws://${accountId}/${region}`], { cwd: PROJECT_ROOT, env });
  if (br.ok) return [true, 'CDK bootstrapped successfully'];
  return [false, `CDK bootstrap failed: ${br.stderr || br.stdout}`];
}

export function startCdkDeploy(region) {
  const env = { ...process.env, CDK_DEFAULT_REGION: region, AWS_DEFAULT_REGION: region, AWS_REGION: region };
  try {
    const proc = spawn(
      'npx',
      [
        'cdk',
        'deploy',
        'EcommerceMarketplaceSampleApplication',
        '--require-approval',
        'never',
        '--output',
        quote(path.join(PROJECT_ROOT, 'cdk.out.deploy')),
      ],
      {
        cwd: PROJECT_ROOT,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        ...(process.platform === 'win32' ? { shell: true } : {}),
      },
    );
    // Merge stderr into stdout for easy reading
    let output = '';
    proc.stdout.on('data', (d) => {
      output += d.toString();
    });
    proc.stderr.on('data', (d) => {
      output += d.toString();
    });
    proc._output = () => output;
    return [true, '', proc];
  } catch (e) {
    if (e.code === 'ENOENT') return [false, 'npx not found. Ensure Node.js 22.x is installed.', null];
    return [false, e.message, null];
  }
}

export function startSecurityDeploy(region) {
  const env = {
    ...process.env,
    CDK_DEFAULT_REGION: region,
    AWS_DEFAULT_REGION: region,
    AWS_REGION: region,
  };
  try {
    const proc = spawn(
      'npx',
      [
        'cdk',
        'deploy',
        'SecurityOpsSampleApplication',
        '--require-approval',
        'never',
        '--output',
        quote(path.join(PROJECT_ROOT, 'cdk.out.security-deploy')),
      ],
      {
        cwd: PROJECT_ROOT,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        ...(process.platform === 'win32' ? { shell: true } : {}),
      },
    );
    let output = '';
    proc.stdout.on('data', (d) => {
      output += d.toString();
    });
    proc.stderr.on('data', (d) => {
      output += d.toString();
    });
    proc._output = () => output;
    return [true, '', proc];
  } catch (e) {
    if (e.code === 'ENOENT') return [false, 'npx not found. Ensure Node.js 22.x is installed.', null];
    return [false, e.message, null];
  }
}

export function getStackStatus(stackName, region) {
  const r = run([
    'aws',
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    stackName,
    '--query',
    'Stacks[0].StackStatus',
    '--output',
    'text',
    '--region',
    region,
  ]);
  return r.ok && r.stdout ? r.stdout : null;
}

export function getStackEvents(stackName, region) {
  const r = run([
    'aws',
    'cloudformation',
    'describe-stack-events',
    '--stack-name',
    stackName,
    '--query',
    'StackEvents[*].[EventId,ResourceStatus,ResourceType,LogicalResourceId]',
    '--output',
    'text',
    '--region',
    region,
  ]);
  if (!r.ok) return [];
  return r.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('\t');
      if (parts.length < 4) return null;
      return { event_id: parts[0], status: parts[1], resource_type: parts[2], logical_id: parts[3] };
    })
    .filter(Boolean);
}

export function deleteStack(stackName, region) {
  const env = { ...process.env, CDK_DEFAULT_REGION: region, AWS_DEFAULT_REGION: region, AWS_REGION: region };
  const r = run(
    ['npx', 'cdk', 'destroy', stackName, '--force', '--output', quote(path.join(PROJECT_ROOT, 'cdk.out.destroy'))],
    { cwd: PROJECT_ROOT, env },
  );
  if (r.ok) return [true, ''];
  // Fallback to CloudFormation
  return deleteStackCfn(stackName, region);
}

function deleteStackCfn(stackName, region) {
  const r = run(['aws', 'cloudformation', 'delete-stack', '--stack-name', stackName, '--region', region]);
  if (r.ok) return [true, ''];
  return [false, r.stderr || r.stdout];
}

export function initiateStackDelete(stackName, region) {
  return deleteStackCfn(stackName, region);
}

export function waitStackDelete(stackName, region) {
  const r = run([
    'aws',
    'cloudformation',
    'wait',
    'stack-delete-complete',
    '--stack-name',
    stackName,
    '--region',
    region,
  ]);
  if (r.ok) return [true, ''];
  return [false, r.stderr || r.stdout];
}

export function getQueueUrl(region) {
  const r = run([
    'aws',
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    CDK_STACK_NAME,
    '--query',
    'Stacks[0].Outputs[?OutputKey==`PhaseQueueUrl`].OutputValue',
    '--output',
    'text',
    '--region',
    region,
  ]);
  const url = r.stdout;
  return r.ok && url && url !== 'None' ? url : null;
}

export function purgeQueue(queueUrl, region) {
  const r = run(['aws', 'sqs', 'purge-queue', '--queue-url', queueUrl, '--region', region]);
  if (r.ok) return [true, ''];
  return [false, r.stderr || r.stdout];
}

export function sendSqsMessage(queueUrl, phase, duration, region) {
  const messageGroupId = 'ecommerce-phases';
  const body = JSON.stringify({
    phase,
    duration_seconds: duration,
    demo_mode: true,
    sequence: 0,
    message_group_id: messageGroupId,
    fault_injection: true,
  });
  const r = run([
    'aws',
    'sqs',
    'send-message',
    '--queue-url',
    queueUrl,
    '--message-body',
    quote(body),
    '--message-group-id',
    messageGroupId,
    '--region',
    region,
  ]);
  if (r.ok) {
    try {
      const resp = JSON.parse(r.stdout);
      return [true, resp.MessageId || 'unknown'];
    } catch {
      return [true, 'unknown'];
    }
  }
  return [false, r.stderr || r.stdout];
}

// ── SecurityOps Queue helpers ──────────────────────────────────

export function getSecurityQueueUrl(region) {
  const r = run([
    'aws',
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    SECURITY_CDK_STACK_NAME,
    '--query',
    'Stacks[0].Outputs[?OutputKey==`PhaseQueueUrl`].OutputValue',
    '--output',
    'text',
    '--region',
    region,
  ]);
  const url = r.stdout;
  return r.ok && url && url !== 'None' ? url : null;
}

const SECURITY_PHASE_INDEX = { baseline: 0, reconnaissance: 1, escalation: 2, cleanup: 3 };

export function sendSecuritySqsMessage(queueUrl, phaseName, region) {
  const messageGroupId = 'securityops-phases';
  const body = JSON.stringify({
    phase: phaseName,
    sequence: SECURITY_PHASE_INDEX[phaseName] ?? 0,
    injected: true,
    deployment_id: messageGroupId,
  });
  const r = run([
    'aws',
    'sqs',
    'send-message',
    '--queue-url',
    queueUrl,
    '--message-body',
    quote(body),
    '--message-group-id',
    messageGroupId,
    '--region',
    region,
  ]);
  if (r.ok) {
    try {
      const resp = JSON.parse(r.stdout);
      return [true, resp.MessageId || 'unknown'];
    } catch {
      return [true, 'unknown'];
    }
  }
  return [false, r.stderr || r.stdout];
}

export function listEcommerceLogGroups(region) {
  const prefixes = ['/ecommerce/', '/aws/lambda/ecommerce-', '/aws/lambda/EcommerceMarketplaceSam-'];
  const all = [];
  for (const prefix of prefixes) {
    const r = run([
      'aws',
      'logs',
      'describe-log-groups',
      '--log-group-name-prefix',
      prefix,
      '--query',
      'logGroups[*].logGroupName',
      '--output',
      'json',
      '--region',
      region,
    ]);
    if (r.ok) {
      try {
        all.push(...(JSON.parse(r.stdout) || []));
      } catch {
        /* skip */
      }
    }
  }
  return all;
}

export function listSecurityOpsLogGroups(region) {
  const r = run([
    'aws',
    'logs',
    'describe-log-groups',
    '--log-group-name-prefix',
    '/securityops/',
    '--query',
    'logGroups[*].logGroupName',
    '--output',
    'json',
    '--region',
    region,
  ]);
  if (r.ok) {
    try {
      return JSON.parse(r.stdout) || [];
    } catch {
      return [];
    }
  }
  return [];
}

export function deleteLogGroup(logGroupName, region) {
  const r = run(['aws', 'logs', 'delete-log-group', '--log-group-name', logGroupName, '--region', region]);
  if (r.ok) return [true, ''];
  return [false, r.stderr || r.stdout];
}

// ── SNS / Alarm Notification helpers ─────────────────────────────────

export function getSnsTopicArn(region) {
  const r = run([
    'aws',
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    CDK_STACK_NAME,
    '--query',
    'Stacks[0].Outputs[?OutputKey==`AlarmNotificationTopicArn`].OutputValue',
    '--output',
    'text',
    '--region',
    region,
  ]);
  const arn = r.stdout;
  return r.ok && arn && arn !== 'None' ? arn : null;
}

export function subscribeEmailToTopic(topicArn, email, region) {
  const r = run([
    'aws',
    'sns',
    'subscribe',
    '--topic-arn',
    topicArn,
    '--protocol',
    'email',
    '--notification-endpoint',
    email,
    '--region',
    region,
    '--output',
    'json',
  ]);
  if (r.ok) {
    try {
      const resp = JSON.parse(r.stdout);
      return [true, resp.SubscriptionArn || 'pending'];
    } catch {
      return [true, 'pending'];
    }
  }
  return [false, r.stderr || r.stdout];
}

export function attachSnsToAlarm(alarmName, topicArn, region) {
  const descR = run([
    'aws',
    'cloudwatch',
    'describe-alarms',
    '--alarm-names',
    alarmName,
    '--region',
    region,
    '--output',
    'json',
  ]);
  if (!descR.ok || !descR.stdout) return [false, 'Could not describe alarm'];

  let alarm;
  try {
    const resp = JSON.parse(descR.stdout);
    const alarms = resp.MetricAlarms || [];
    if (!alarms.length) return [false, `Alarm '${alarmName}' not found`];
    alarm = alarms[0];
  } catch {
    return [false, 'Failed to parse alarm data'];
  }

  const actions = alarm.AlarmActions || [];
  if (actions.includes(topicArn)) return [true, ''];
  actions.push(topicArn);

  const putCmd = [
    'aws',
    'cloudwatch',
    'put-metric-alarm',
    '--alarm-name',
    alarm.AlarmName,
    '--metric-name',
    alarm.MetricName,
    '--namespace',
    alarm.Namespace,
    '--statistic',
    alarm.Statistic || 'Sum',
    '--period',
    String(alarm.Period),
    '--evaluation-periods',
    String(alarm.EvaluationPeriods),
    '--threshold',
    String(alarm.Threshold),
    '--comparison-operator',
    alarm.ComparisonOperator,
    '--alarm-actions',
    ...actions,
    '--region',
    region,
  ];

  if (alarm.Dimensions && alarm.Dimensions.length) {
    const dims = alarm.Dimensions.map((d) => `Name=${d.Name},Value=${d.Value}`);
    putCmd.push('--dimensions', ...dims);
  }
  if (alarm.TreatMissingData) {
    putCmd.push('--treat-missing-data', alarm.TreatMissingData);
  }

  const putR = run(putCmd);
  if (putR.ok) return [true, ''];
  return [false, putR.stderr || putR.stdout];
}

export function listTopicSubscriptions(topicArn, region) {
  const r = run([
    'aws',
    'sns',
    'list-subscriptions-by-topic',
    '--topic-arn',
    topicArn,
    '--region',
    region,
    '--output',
    'json',
  ]);
  if (r.ok) {
    try {
      const resp = JSON.parse(r.stdout);
      return [true, resp.Subscriptions || []];
    } catch {
      return [true, []];
    }
  }
  return [false, r.stderr || r.stdout];
}

// ── AgenticAI helpers ────────────────────────────────────────────

export function startAgenticaiDeploy(region) {
  const env = {
    ...process.env,
    CDK_DEFAULT_REGION: region,
    AWS_DEFAULT_REGION: region,
    AWS_REGION: region,
  };
  try {
    const proc = spawn(
      'npx',
      [
        'cdk',
        'deploy',
        'AgenticAISampleApplication',
        '--require-approval',
        'never',
        '--output',
        quote(path.join(PROJECT_ROOT, 'cdk.out.agenticai-deploy')),
      ],
      {
        cwd: PROJECT_ROOT,
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        ...(process.platform === 'win32' ? { shell: true } : {}),
      },
    );
    let output = '';
    proc.stdout.on('data', (d) => {
      output += d.toString();
    });
    proc.stderr.on('data', (d) => {
      output += d.toString();
    });
    proc._output = () => output;
    return [true, '', proc];
  } catch (e) {
    if (e.code === 'ENOENT') return [false, 'npx not found. Ensure Node.js 22.x is installed.', null];
    return [false, e.message, null];
  }
}

export function getAgenticaiRuntimeInfo(region) {
  // Get RuntimeId from stack outputs
  const rIdR = run([
    'aws',
    'cloudformation',
    'describe-stacks',
    '--stack-name',
    AGENTICAI_CDK_STACK_NAME,
    '--query',
    'Stacks[0].Outputs[?OutputKey==`AgentRuntimeId`].OutputValue',
    '--output',
    'text',
    '--region',
    region,
  ]);
  const runtimeId = rIdR.ok && rIdR.stdout && rIdR.stdout !== 'None' ? rIdR.stdout : null;

  // Get account ID
  const acctR = run(['aws', 'sts', 'get-caller-identity', '--query', 'Account', '--output', 'text']);
  const accountId = acctR.ok && acctR.stdout ? acctR.stdout : null;

  // Runtime ID from stack output is already the full runtime name
  // e.g. "AgenticAISampleApplication_AwsSupportAgent-wdmjp6AZi4"
  const stackUnderscore = AGENTICAI_CDK_STACK_NAME.replace(/-/g, '_');
  const runtimeName = runtimeId || `${stackUnderscore}_AwsSupportAgent`;

  return { runtimeId, runtimeName, accountId };
}

export function ensureXrayTransactionSearch(region) {
  const destR = run(['aws', 'xray', 'get-trace-segment-destination', '--region', region], { timeout: 30000 });
  if (!destR.ok) return [false, destR.stderr];

  try {
    const destResult = JSON.parse(destR.stdout);
    const destination = destResult?.Destination?.Status || destResult?.Destination;
    if (destination === 'CloudWatchLogs') return [true, ''];
  } catch (err) {
    return [false, err.message || String(err)];
  }

  const acctR = run(['aws', 'sts', 'get-caller-identity', '--query', 'Account', '--output', 'text'], {
    timeout: 15000,
  });
  if (!acctR.ok) return [false, acctR.stderr];
  const accountId = acctR.stdout;

  const policyDocument = JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Sid: 'TransactionSearchXRayAccess',
        Effect: 'Allow',
        Principal: { Service: 'xray.amazonaws.com' },
        Action: 'logs:PutLogEvents',
        Resource: [
          `arn:aws:logs:${region}:${accountId}:log-group:aws/spans:*`,
          `arn:aws:logs:${region}:${accountId}:log-group:/aws/application-signals/data:*`,
        ],
        Condition: {
          ArnLike: { 'aws:SourceArn': `arn:aws:xray:${region}:${accountId}:*` },
          StringEquals: { 'aws:SourceAccount': accountId },
        },
      },
    ],
  });

  // Windows: write JSON to temp file and pass via file:// to avoid cmd.exe mangling.
  if (process.platform === 'win32') {
    const policyFile = path.join(os.tmpdir(), `cwl-xray-policy-${Date.now()}.json`);
    try {
      fs.writeFileSync(policyFile, policyDocument, { encoding: 'utf-8' });
      const policyR = run(
        [
          'aws',
          'logs',
          'put-resource-policy',
          '--region',
          region,
          '--policy-name',
          'TransactionSearchAccess',
          '--policy-document',
          `file://${policyFile}`,
        ],
        { timeout: 30000 },
      );
      if (!policyR.ok) return [false, policyR.stderr];
    } finally {
      try {
        fs.unlinkSync(policyFile);
      } catch {
        /* best effort */
      }
    }
  } else {
    const policyR = run(
      [
        'aws',
        'logs',
        'put-resource-policy',
        '--region',
        region,
        '--policy-name',
        'TransactionSearchAccess',
        '--policy-document',
        policyDocument,
      ],
      { timeout: 30000 },
    );
    if (!policyR.ok) return [false, policyR.stderr];
  }

  const destUpdR = run(
    ['aws', 'xray', 'update-trace-segment-destination', '--region', region, '--destination', 'CloudWatchLogs'],
    { timeout: 30000 },
  );
  if (!destUpdR.ok) return [false, destUpdR.stderr];

  // Windows: write JSON to temp file and pass via file:// to avoid cmd.exe mangling.
  const ruleJson = JSON.stringify({ Probabilistic: { DesiredSamplingPercentage: 100 } });
  if (process.platform === 'win32') {
    const ruleFile = path.join(os.tmpdir(), `cwl-xray-rule-${Date.now()}.json`);
    try {
      fs.writeFileSync(ruleFile, ruleJson, { encoding: 'utf-8' });
      const ruleR = run(
        [
          'aws',
          'xray',
          'update-indexing-rule',
          '--region',
          region,
          '--name',
          'Default',
          '--rule',
          `file://${ruleFile}`,
        ],
        { timeout: 30000 },
      );
      if (!ruleR.ok) return [false, ruleR.stderr];
    } finally {
      try {
        fs.unlinkSync(ruleFile);
      } catch {
        /* best effort */
      }
    }
  } else {
    const ruleR = run(
      ['aws', 'xray', 'update-indexing-rule', '--region', region, '--name', 'Default', '--rule', ruleJson],
      { timeout: 30000 },
    );
    if (!ruleR.ok) return [false, ruleR.stderr];
  }

  return [true, ''];
}

export function invokeAgentRuntime(runtimeArn, payload, sessionId, region) {
  const outfile = path.join(os.tmpdir(), `agent-response-${Date.now()}.json`);

  // AWS CLI blob parameters expect base64-encoded content
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64');

  const args = [
    'aws',
    'bedrock-agentcore',
    'invoke-agent-runtime',
    '--agent-runtime-arn',
    runtimeArn,
    '--payload',
    payloadB64,
    '--cli-read-timeout',
    '300',
    '--region',
    region,
    outfile,
  ];
  if (sessionId && sessionId.length >= 33) {
    args.splice(args.length - 1, 0, '--runtime-session-id', sessionId);
  }

  const r = run(args, { timeout: 5 * 60 * 1000 });
  if (!r.ok) {
    return { ok: false, error: r.stderr || r.stdout, sessionId: null, response: null };
  }

  // Parse the outfile for the response body (may be base64-encoded blob)
  try {
    const raw = fs.readFileSync(outfile, 'utf-8');
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Response might be base64-encoded — try decoding
      const decoded = Buffer.from(raw.trim(), 'base64').toString('utf-8');
      parsed = JSON.parse(decoded);
    }
    // Extract session ID from CLI stdout (JSON with runtimeSessionId)
    let returnedSessionId = sessionId;
    try {
      const meta = JSON.parse(r.stdout);
      if (meta.runtimeSessionId) returnedSessionId = meta.runtimeSessionId;
    } catch {
      /* use provided sessionId */
    }
    return { ok: true, error: null, sessionId: returnedSessionId, response: parsed };
  } catch (e) {
    return { ok: false, error: `Failed to parse response: ${e.message}`, sessionId: null, response: null };
  } finally {
    try {
      fs.unlinkSync(outfile);
    } catch {
      /* ignore */
    }
  }
}

export function listAgenticaiLogGroups(region) {
  const r = run([
    'aws',
    'logs',
    'describe-log-groups',
    '--log-group-name-prefix',
    '/aws/bedrock-agentcore/',
    '--query',
    'logGroups[*].logGroupName',
    '--output',
    'json',
    '--region',
    region,
  ]);
  if (r.ok) {
    try {
      return JSON.parse(r.stdout) || [];
    } catch {
      return [];
    }
  }
  return [];
}
