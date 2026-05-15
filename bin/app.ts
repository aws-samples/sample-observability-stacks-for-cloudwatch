#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { EcommerceMarketplaceSampleApplication } from '../lib/ecommerce-stack.js';
import { SecurityOpsPrimaryStack } from '../lib/securityops-stack.js';
import { AgenticAISampleApplication } from '../lib/agenticai-stack.js';

const app = new cdk.App();

// E-Commerce Marketplace Stack
new EcommerceMarketplaceSampleApplication(app, 'EcommerceMarketplaceSampleApplication', {
  description: 'E-Commerce Marketplace Sample Application for CloudWatch',
});

// SecurityOps Stack
new SecurityOpsPrimaryStack(app, 'SecurityOpsSampleApplication', {
  description: 'SecurityOps scenario infrastructure with orchestration and monitoring',
});

// AgenticAI Stack
new AgenticAISampleApplication(app, 'AgenticAISampleApplication', {
  description: 'AgenticAI Bedrock AgentCore agent with CloudWatch observability',
});
