"""
CloudWatch Synthetics canary handler for AgenticAI agent health checks.

This script runs as a CloudWatch Synthetics canary on a recurring schedule.
It invokes the Bedrock AgentCore runtime with a test prompt and verifies
the agent returns a valid response.

Injects W3C traceparent header at the HTTP level via botocore event hooks
to ensure trace context propagates and canary spans appear in aws/spans.

Environment variables (set by CDK stack):
  AGENT_RUNTIME_ARN: ARN of the AgentCore runtime to invoke
  AWS_REGION: AWS region (default: us-east-1)
  TEST_PROMPT: Prompt to send to the agent
"""

import json
import os
import random
import time
import uuid
from typing import Any

import boto3
from aws_synthetics.common import synthetics_logger as logger

PROMPTS = [
    "Tell me about Amazon S3",
    "What is 2 multiplied by 2? Just give me the answer.",
]


def _make_traceparent() -> str:
    """Generate a W3C traceparent with sampled flag set."""
    trace_id = uuid.uuid4().hex
    span_id = uuid.uuid4().hex[:16]
    return f"00-{trace_id}-{span_id}-01"


def handler(event: dict, context: Any) -> str:
    runtime_arn = os.environ.get("AGENT_RUNTIME_ARN")
    region = os.environ.get("AWS_REGION", "us-east-1")
    test_prompt = random.choice(PROMPTS)

    logger.info("Starting agent health check for runtime: %s", runtime_arn)

    client = boto3.client("bedrock-agentcore", region_name=region)
    payload = json.dumps({"prompt": test_prompt})
    session_id = f"canary-health-{uuid.uuid4()}"
    traceparent = _make_traceparent()

    # Inject traceparent at the HTTP header level via botocore events
    def add_trace_header(request, **kwargs):
        request.headers["traceparent"] = traceparent
        request.headers["X-Amzn-Trace-Id"] = (
            f"Root=1-{uuid.uuid4().hex[:8]}-{uuid.uuid4().hex[:24]};Sampled=1"
        )

    client.meta.events.register(
        "before-send.bedrock-agentcore.InvokeAgentRuntime", add_trace_header
    )

    start_time = time.time()

    try:
        response = client.invoke_agent_runtime(
            agentRuntimeArn=runtime_arn,
            runtimeSessionId=session_id,
            payload=payload,
        )
    except Exception as e:
        raise RuntimeError(f"Agent invocation failed: {str(e)[:500]}") from e

    latency_ms = int((time.time() - start_time) * 1000)

    response_body = response["response"].read()
    response_data = json.loads(response_body)

    if not response_data:
        raise ValueError("Agent returned empty response")

    response_text = json.dumps(response_data)

    logger.info(
        "Agent responded in %dms, response length: %d", latency_ms, len(response_text)
    )
    logger.info("Response preview: %s", response_text[:200])
    logger.info("Trace context: %s", traceparent)

    return "Canary completed successfully"
