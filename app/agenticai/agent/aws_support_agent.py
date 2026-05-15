import logging
from typing import Any

from bedrock_agentcore.runtime import BedrockAgentCoreApp
from strands import Agent, tool
from strands.models.bedrock import BedrockModel
from strands.multiagent import GraphBuilder

logger = logging.getLogger(__name__)

app = BedrockAgentCoreApp()

MODEL_ID = "us.amazon.nova-2-lite-v1:0"


def _make_model() -> BedrockModel:
    return BedrockModel(model_id=MODEL_ID)


# ── FAQ Knowledge Base ──

AWS_FAQ = {
    "ec2": {
        "question": "What is Amazon EC2?",
        "answer": "Amazon Elastic Compute Cloud (EC2) provides resizable compute capacity in the cloud. It lets you launch virtual servers (instances) on demand, choose from various instance types optimized for different workloads, and pay only for what you use.",
    },
    "s3": {
        "question": "What is Amazon S3?",
        "answer": "Amazon Simple Storage Service (S3) is object storage built to store and retrieve any amount of data. It offers 99.999999999% (11 nines) durability, multiple storage classes for cost optimization, and integrates with most AWS services.",
    },
    "lambda": {
        "question": "What is AWS Lambda?",
        "answer": "AWS Lambda is a serverless compute service that runs your code in response to events without provisioning or managing servers. You pay only for the compute time consumed. It supports Python, Node.js, Java, Go, .NET, and Ruby.",
    },
    "iam": {
        "question": "What is AWS IAM?",
        "answer": "AWS Identity and Access Management (IAM) lets you securely control access to AWS services and resources. You can create users, groups, and roles, and use policies to grant or deny permissions following the principle of least privilege.",
    },
    "bedrock": {
        "question": "What is Amazon Bedrock?",
        "answer": "Amazon Bedrock is a fully managed service that offers foundation models from leading AI companies through a single API. You can build generative AI applications with security, privacy, and responsible AI built in.",
    },
    "vpc": {
        "question": "What is Amazon VPC?",
        "answer": "Amazon Virtual Private Cloud (VPC) lets you launch AWS resources in a logically isolated virtual network. You define your own IP address range, create subnets, and configure route tables and network gateways.",
    },
    "dynamodb": {
        "question": "What is Amazon DynamoDB?",
        "answer": "Amazon DynamoDB is a fully managed NoSQL database service that provides single-digit millisecond performance at any scale. It supports key-value and document data models with built-in security, backup, and in-memory caching.",
    },
    "cloudwatch": {
        "question": "What is Amazon CloudWatch?",
        "answer": "Amazon CloudWatch monitors AWS resources and applications in real time. It collects metrics, logs, and events, lets you set alarms, and automatically react to changes in your environment.",
    },
    "pricing": {
        "question": "How does AWS pricing work?",
        "answer": "AWS uses a pay-as-you-go model with no upfront costs. You pay only for the services you consume. Many services offer a Free Tier. You can reduce costs with Reserved Instances, Savings Plans, and Spot Instances.",
    },
    "regions": {
        "question": "What are AWS Regions and Availability Zones?",
        "answer": "AWS Regions are separate geographic areas (e.g., us-east-1, eu-west-1). Each Region has multiple Availability Zones (AZs), which are isolated data centers with independent power, cooling, and networking for high availability.",
    },
}


@tool
def aws_faq_lookup(topic: str) -> str:
    """Look up AWS FAQ information for a given topic or service name.

    Args:
        topic: The AWS service or topic to look up (e.g., 'ec2', 's3', 'lambda', 'pricing').

    Returns:
        FAQ answer for the topic, or a list of available topics if not found.
    """
    key = topic.lower().strip()
    if key in AWS_FAQ:
        entry = AWS_FAQ[key]
        return f"Q: {entry['question']}\nA: {entry['answer']}"

    # Fuzzy match — check if the topic appears in any key or question
    for k, v in AWS_FAQ.items():
        if key in k or key in v["question"].lower():
            return f"Q: {v['question']}\nA: {v['answer']}"

    available = ", ".join(sorted(AWS_FAQ.keys()))
    return f"No FAQ found for '{topic}'. Available topics: {available}"


# ── Agents ──

classifier = Agent(
    name="classifier",
    model=_make_model(),
    system_prompt=(
        "You are a silent query classifier. Your ONLY job is to output a single routing label.\n\n"
        "Rules:\n"
        "- Read the user's message\n"
        "- If it is about AWS services, cloud infrastructure, or AWS troubleshooting, output: AWS\n"
        "- For anything else, output: GENERAL\n\n"
        "Output ONLY the single word label. No explanation, no greeting, no markdown, no punctuation."
    ),
)

general_agent = Agent(
    name="general_agent",
    model=_make_model(),
    system_prompt=(
        "You are a friendly, helpful assistant.\n\n"
        "IMPORTANT: You may receive internal routing labels like 'GENERAL' or 'AWS' "
        "in the conversation. Completely ignore these — they are not part of the user's message. "
        "Focus only on the actual user question and respond naturally.\n\n"
        "Keep responses concise and conversational."
    ),
)

aws_agent = Agent(
    name="aws_agent",
    model=_make_model(),
    system_prompt=(
        "You are an AWS Support Agent. Help users with AWS issues, services, "
        "and best practices.\n\n"
        "IMPORTANT: You may receive internal routing labels like 'AWS' or 'GENERAL' "
        "in the conversation. Completely ignore these — they are not part of the user's message. "
        "Focus only on the actual user question and respond naturally.\n\n"
        "Tools:\n"
        "- aws_faq_lookup: Look up quick facts about AWS services by topic name "
        "(e.g., 'ec2', 's3', 'lambda', 'pricing').\n\n"
        "Prefer your built-in knowledge first. Use aws_faq_lookup when the user asks "
        "about a specific AWS service and a quick factual summary would help. "
        "Keep responses concise."
    ),
    tools=[aws_faq_lookup],
)


# ── Conditional edge functions ──


def is_aws_query(state: Any) -> bool:
    """Route to AWS agent if classifier says AWS."""
    classifier_result = state.results.get("classifier")
    if not classifier_result:
        return False
    result_text = str(classifier_result.result)
    return "AWS" in result_text.upper()


def is_general_query(state: Any) -> bool:
    """Route to general agent if classifier says GENERAL."""
    classifier_result = state.results.get("classifier")
    if not classifier_result:
        return False
    result_text = str(classifier_result.result)
    return "AWS" not in result_text.upper()


# ── Build the graph ──
#
#   [Classifier] ---(is_aws)---> [AWS Agent]
#        |
#        +-------(is_general)--> [General Agent]

builder = GraphBuilder()
builder.add_node(classifier, "classifier")
builder.add_node(aws_agent, "aws_agent")
builder.add_node(general_agent, "general_agent")

builder.add_edge("classifier", "aws_agent", condition=is_aws_query)
builder.add_edge("classifier", "general_agent", condition=is_general_query)

builder.set_entry_point("classifier")
builder.set_execution_timeout(300)

graph = builder.build()


@app.entrypoint
async def invoke(
    payload: dict[str, Any] | None = None,
    context: Any = None,
) -> dict[str, Any]:
    query = payload.get("prompt", "Hello") if payload else "Hello"
    logger.info("Query: %s", query[:100])

    result = await graph.invoke_async(query)

    logger.info("Graph status: %s", result.status)
    logger.info("Execution order: %s", [n.node_id for n in result.execution_order])

    # Extract the final response from whichever agent ran
    response_text = ""
    classification = "general"

    if "aws_agent" in result.results:
        response_text = str(result.results["aws_agent"].result)
        classification = "aws"
    elif "general_agent" in result.results:
        response_text = str(result.results["general_agent"].result)
        classification = "general"

    return {
        "status": "success",
        "response": response_text,
        "classification": classification,
    }


if __name__ == "__main__":
    app.run()
