# cfnresponse module - provides send() for CloudFormation custom resource responses
# This replicates the cfnresponse module that AWS auto-injects for inline Lambda code.
# Required when using Code.fromAsset instead of Code.fromInline.

import json
import logging

import urllib3

SUCCESS = "SUCCESS"
FAILED = "FAILED"

logger = logging.getLogger(__name__)
logger.setLevel(logging.DEBUG)

http = urllib3.PoolManager()


def send(
    event,
    context,
    responseStatus,
    responseData,
    physicalResourceId=None,
    noEcho=False,
    reason=None,
):
    """Send a response to CloudFormation for a custom resource request.

    Replicates the cfnresponse module that AWS auto-injects for inline Lambda code.
    Required when using Code.fromAsset instead of Code.fromInline.
    """
    responseUrl = event["ResponseURL"]

    responseBody = {
        "Status": responseStatus,
        "Reason": reason
        or ("See the details in CloudWatch Log Stream: " + context.log_stream_name),
        "PhysicalResourceId": physicalResourceId or context.log_stream_name,
        "StackId": event["StackId"],
        "RequestId": event["RequestId"],
        "LogicalResourceId": event["LogicalResourceId"],
        "NoEcho": noEcho,
        "Data": responseData or {},
    }

    json_responseBody = json.dumps(responseBody)
    logger.debug("Response body: %s", json_responseBody)

    headers = {"content-type": "", "content-length": str(len(json_responseBody))}

    try:
        response = http.request(
            "PUT", responseUrl, headers=headers, body=json_responseBody
        )
        logger.info("Status code: %s", response.status)
    except Exception as e:
        logger.error("send failed executing http.request: error=%s", e)
