"""
CloudFormation custom resource handler that triggers a CodeBuild project
and waits for it to complete. Used during stack deployment to build the
agent Docker image and push it to ECR.

Resource Properties (from CDK CustomResource):
  ProjectName: Name of the CodeBuild project to trigger
  WaitForCompletion: Whether to poll until build finishes
"""

import json
import logging
import time
from typing import Any

import boto3
import cfnresponse

logger = logging.getLogger()
logger.setLevel(logging.INFO)

codebuild = boto3.client("codebuild")


def handler(event: dict, context: Any) -> None:
    safe_event = {k: v for k, v in event.items() if k != "ResponseURL"}
    logger.info("Received event: %s", json.dumps(safe_event))
    try:
        if event["RequestType"] == "Delete":
            cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
            return

        project_name = event["ResourceProperties"]["ProjectName"]

        project_info = codebuild.batch_get_projects(names=[project_name])
        if not project_info["projects"]:
            raise LookupError(f"CodeBuild project '{project_name}' not found")

        response = codebuild.start_build(projectName=project_name)
        build_id = response["build"]["id"]
        logger.info(f"Started build: {build_id}")

        max_wait_time = context.get_remaining_time_in_millis() / 1000 - 30
        start_time = time.time()

        while True:
            if time.time() - start_time > max_wait_time:
                cfnresponse.send(
                    event,
                    context,
                    cfnresponse.FAILED,
                    {"Error": f"Build {build_id} timed out"},
                )
                return

            build_response = codebuild.batch_get_builds(ids=[build_id])
            build_status = build_response["builds"][0]["buildStatus"]

            if build_status == "SUCCEEDED":
                cfnresponse.send(
                    event,
                    context,
                    cfnresponse.SUCCESS,
                    {"BuildId": build_id, "Status": build_status},
                )
                return
            elif build_status in ["FAILED", "FAULT", "STOPPED", "TIMED_OUT"]:
                cfnresponse.send(
                    event,
                    context,
                    cfnresponse.FAILED,
                    {"Error": f"Build {build_id} failed: {build_status}"},
                )
                return

            logger.info(f"Build status: {build_status}")
            time.sleep(30)

    except Exception as e:
        logger.error("Error: %s", str(e))
        cfnresponse.send(event, context, cfnresponse.FAILED, {"Error": str(e)})
