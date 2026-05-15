/**
 * Type declarations for the AWS CLI wrapper module (aws.js).
 */

import { ChildProcess } from 'child_process';

/** ChildProcess with a custom _output() method added by the spawn wrapper. */
export interface CdkProcess extends ChildProcess {
  _output(): string;
}

export function detectRegion(): string | null;
export function ensureCdkBootstrap(region: string): [boolean, string];
export function startCdkDeploy(region: string): [boolean, string, CdkProcess | null];
export function startSecurityDeploy(region: string): [boolean, string, CdkProcess | null];
export function getStackStatus(stackName: string, region: string): string | null;
export function getStackEvents(stackName: string, region: string): Array<{
  event_id: string;
  status: string;
  resource_type: string;
  logical_id: string;
}>;
export function deleteStack(stackName: string, region: string): [boolean, string];
export function initiateStackDelete(stackName: string, region: string): [boolean, string];
export function waitStackDelete(stackName: string, region: string): [boolean, string];
export function getQueueUrl(region: string): string | null;
export function purgeQueue(queueUrl: string, region: string): [boolean, string];
export function sendSqsMessage(queueUrl: string, phase: number, duration: number, region: string): [boolean, string];
export function getSecurityQueueUrl(region: string): string | null;
export function sendSecuritySqsMessage(queueUrl: string, phaseName: string, region: string): [boolean, string];
export function listEcommerceLogGroups(region: string): string[];
export function listSecurityOpsLogGroups(region: string): string[];
export function deleteLogGroup(logGroupName: string, region: string): [boolean, string];
export function getSnsTopicArn(region: string): string | null;
export function subscribeEmailToTopic(topicArn: string, email: string, region: string): [boolean, string];
export function attachSnsToAlarm(alarmName: string, topicArn: string, region: string): [boolean, string];
export function listTopicSubscriptions(topicArn: string, region: string): [boolean, any[]];
export function startAgenticaiDeploy(region: string): [boolean, string, CdkProcess | null];
export function getAgenticaiRuntimeInfo(region: string): { runtimeId: string | null; runtimeName: string; accountId: string | null };
export function ensureXrayTransactionSearch(region: string): [boolean, string];
export function listAgenticaiLogGroups(region: string): string[];
export function invokeAgentRuntime(runtimeArn: string, payload: Record<string, any>, sessionId: string | null, region: string): {
  ok: boolean;
  error: string | null;
  sessionId: string | null;
  response: Record<string, any> | null;
};
