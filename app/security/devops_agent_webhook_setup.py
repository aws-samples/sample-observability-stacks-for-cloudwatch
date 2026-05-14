"""CloudFormation custom resource handler for DevOps Agent webhook setup.

Uses raw HTTP requests with SigV4 signing to call the DevOps Agent API.

The webhook creation is a two-step process:
1. RegisterService — registers an eventChannel service at the account level
2. AssociateService — associates it with a specific agent space, which
   returns the webhook URL and HMAC secret in the response
"""

import json
import os
from typing import Any

import boto3
import botocore.auth
import botocore.awsrequest
import botocore.session
import cfnresponse
import urllib3

http = urllib3.PoolManager()
secrets_client = boto3.client("secretsmanager")

DEVOPS_AGENT_SERVICE = "aidevops"
REGION = os.environ.get("AWS_REGION", "us-east-1")
API_ENDPOINT = f"https://cp.aidevops.{REGION}.api.aws"
WEBHOOK_SERVICE_NAME = "SecurityOpsAlarmWebhook"


def get_sigv4_credentials() -> Any:
    """Get credentials for SigV4 signing from the Lambda execution role."""
    session = botocore.session.get_session()
    return session.get_credentials().get_frozen_credentials()


def sigv4_request(
    method: str,
    url: str,
    body: str | None = None,
) -> tuple[int, dict[str, Any]]:
    """Make a SigV4-signed HTTP request to the DevOps Agent API."""
    headers = {"Content-Type": "application/json"}
    request = botocore.awsrequest.AWSRequest(
        method=method,
        url=url,
        data=body,
        headers=headers,
    )
    botocore.auth.SigV4Auth(
        get_sigv4_credentials(), DEVOPS_AGENT_SERVICE, REGION
    ).add_auth(request)

    response = http.request(
        method,
        url,
        body=body,
        headers=dict(request.headers),
    )
    return response.status, json.loads(
        response.data.decode("utf-8")
    ) if response.data else {}


def handler(event: dict, context: Any) -> None:
    """CFN custom resource handler for DevOps Agent webhook setup."""
    safe_event = {k: v for k, v in event.items() if k != "ResponseURL"}
    print(f"Received event: {json.dumps(safe_event)}")

    request_type = event["RequestType"]
    props = event["ResourceProperties"]
    agent_space_id = props["AgentSpaceId"]
    secret_arn = props["SecretArn"]

    try:
        if request_type == "Create":
            result = handle_create(agent_space_id, secret_arn)
            cfnresponse.send(
                event,
                context,
                cfnresponse.SUCCESS,
                {},
                physicalResourceId=result.get("service_id", context.log_stream_name),
            )

        elif request_type == "Update":
            physical_id = event.get("PhysicalResourceId", context.log_stream_name)
            cfnresponse.send(
                event, context, cfnresponse.SUCCESS, {}, physicalResourceId=physical_id
            )

        elif request_type == "Delete":
            physical_id = event.get("PhysicalResourceId", "")
            handle_delete(agent_space_id, physical_id, secret_arn)
            cfnresponse.send(
                event, context, cfnresponse.SUCCESS, {}, physicalResourceId=physical_id
            )

    except Exception as e:
        print(f"Error handling {request_type}: {e}")
        cfnresponse.send(
            event, context, cfnresponse.FAILED, {"Error": str(e)}, reason=str(e)
        )


def find_existing_event_channel_service() -> str | None:
    """Return the serviceId of an existing eventChannel service, or None.

    Recovers from "already registered" errors — the account allows only one.
    """
    list_url = f"{API_ENDPOINT}/v1/services/list?filterServiceType=eventChannel"
    next_token = None
    while True:
        url = list_url + (f"&nextToken={next_token}" if next_token else "")
        status, response = sigv4_request("POST", url, "{}")
        if status != 200:
            raise RuntimeError(
                f"ListServices failed with status {status}: {json.dumps(response)}"
            )
        for svc in response.get("services", []):
            if svc.get("serviceType") == "eventChannel":
                return svc.get("serviceId")
        next_token = response.get("nextToken")
        if not next_token:
            return None


def handle_create(agent_space_id: str, secret_arn: str) -> dict[str, str]:
    """Create webhook via two-step process: RegisterService + AssociateService."""

    print("Step 1: Registering eventChannel service")
    register_url = f"{API_ENDPOINT}/v1/register/eventChannel"
    register_body = json.dumps(
        {
            "name": WEBHOOK_SERVICE_NAME,
            "serviceDetails": {
                "eventChannel": {
                    "type": "webhook",
                }
            },
        }
    )

    status, response = sigv4_request("POST", register_url, register_body)
    print(f"RegisterService response: status={status}, body={json.dumps(response)}")

    if status in (200, 201):
        service_id = response.get("serviceId", "")
    elif status == 400 and "already registered" in json.dumps(response).lower():
        print("eventChannel service already registered — recovering existing serviceId")
        service_id = find_existing_event_channel_service()
        if not service_id:
            raise RuntimeError(
                "RegisterService returned 'already registered' but no eventChannel "
                "service was found via ListServices. Manual cleanup required."
            )
        print(f"Recovered existing serviceId: {service_id}")
    else:
        raise RuntimeError(
            f"RegisterService failed with status {status}: {json.dumps(response)}"
        )

    print(f"Service registered: {service_id}")

    print(f"Step 2: Associating service {service_id} with agent space {agent_space_id}")
    associate_url = f"{API_ENDPOINT}/v1/agentspaces/{agent_space_id}/associations"
    associate_body = json.dumps(
        {
            "serviceId": service_id,
            "configuration": {"eventChannel": {}},
        }
    )

    assoc_status, assoc_response = sigv4_request("POST", associate_url, associate_body)
    print(f"AssociateService response: status={assoc_status}")

    if assoc_status not in (200, 201):
        raise RuntimeError(
            f"AssociateService failed with status {assoc_status}: {json.dumps(assoc_response)}"
        )

    webhook = assoc_response.get("webhook", {})
    webhook_url = webhook.get("webhookUrl", "")
    webhook_secret_value = webhook.get("webhookSecret", "")
    webhook_id = webhook.get("webhookId", "")
    association = assoc_response.get("association", {})
    association_id = association.get("associationId", "")

    print(f"Webhook created: id={webhook_id}, url_length={len(webhook_url)}")
    print(f"Association created: id={association_id}")

    secrets_client.put_secret_value(
        SecretId=secret_arn,
        SecretString=json.dumps(
            {
                "webhookUrl": webhook_url,
                "webhookSecret": webhook_secret_value,
                "agentSpaceId": agent_space_id,
                "serviceId": service_id,
                "associationId": association_id,
                "webhookId": webhook_id,
            }
        ),
    )
    print("Webhook credentials stored in Secrets Manager")

    return {"service_id": service_id}


def handle_delete(agent_space_id: str, service_id: str, secret_arn: str) -> None:
    """Clean up: disassociate service, deregister it, clear secret."""

    if service_id:
        try:
            secret_response = secrets_client.get_secret_value(SecretId=secret_arn)
            secret_data = json.loads(secret_response.get("SecretString", "{}"))
            association_id = secret_data.get("associationId", "")

            if association_id:
                disassoc_url = f"{API_ENDPOINT}/v1/agentspaces/{agent_space_id}/associations/{association_id}"
                status, response = sigv4_request("DELETE", disassoc_url)
                print(f"DisassociateService response: status={status}")
                if status not in (200, 204, 404):
                    print(
                        f"Warning: DisassociateService returned unexpected status {status}: {json.dumps(response)}"
                    )
        except Exception as e:
            print(f"Warning: Could not disassociate service: {e}")

        try:
            deregister_url = f"{API_ENDPOINT}/v1/services/{service_id}"
            status, response = sigv4_request("DELETE", deregister_url)
            print(f"DeregisterService response: status={status}")
            if status not in (200, 204, 404):
                print(
                    f"Warning: DeregisterService returned unexpected status {status}: {json.dumps(response)}"
                )
        except Exception as e:
            print(f"Warning: Could not deregister service {service_id}: {e}")

    try:
        secrets_client.put_secret_value(
            SecretId=secret_arn,
            SecretString=json.dumps({}),
        )
        print("Secret value cleared")
    except Exception as e:
        print(f"Warning: Could not clear secret: {e}")
