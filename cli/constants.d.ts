/**
 * Type declarations for the constants module (constants.js).
 */

export interface Feature {
  name: string;
  key: string;
  shortDescription: string;
  description: string;
  /** Full URL template. Supports {region}, and optionally {runtimeId}, {runtimeName}, {accountId}, {stackName} placeholders (agenticai only). */
  urlTemplate: string;
  docsUrl: string;
  /** Additional links rendered below the primary link. urlTemplate supports the same placeholders. */
  extraLinks?: { label: string; urlTemplate: string; description?: string }[];
  /** Labeled prose paragraphs (no URLs) rendered after extraLinks. */
  instructions?: { title: string; body: string }[];
}

export const FEATURES: Feature[];
export const CDK_STACK_NAME: string;
export const STATE_FILE: string;
export const POLL_INTERVAL: number;
export const NOTIFICATION_ALARM_NAMES: string[];

export const SECURITY_CDK_STACK_NAME: string;
export const SECURITY_FEATURES: Feature[];
export const SECURITY_NOTIFICATION_ALARM_NAMES: string[];


export const AGENTICAI_CDK_STACK_NAME: string;
export const AGENTICAI_FEATURES: Feature[];
export const AGENTICAI_NOTIFICATION_ALARM_NAMES: string[];
