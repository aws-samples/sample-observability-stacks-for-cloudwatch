import json
from typing import Any

import boto3
import cfnresponse

sns_client = boto3.client("sns")
cw_client = boto3.client("cloudwatch")


def handler(event: dict, context: Any) -> None:
    """CFN custom resource handler for SNS cleanup on stack deletion.

    On Delete: removes all subscriptions from the alarm notification topic
    and strips the topic ARN from alarm actions to allow clean stack teardown.
    On Create/Update: no-op, returns SUCCESS immediately.
    """
    safe_event = {k: v for k, v in event.items() if k != "ResponseURL"}
    print(f"Received event: {json.dumps(safe_event)}")

    if event["RequestType"] != "Delete":
        cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
        return

    try:
        props = event["ResourceProperties"]
        topic_arn = props["TopicArn"]
        alarm_names = json.loads(props["AlarmNames"])

        # 1. Remove all subscriptions from the topic
        paginator = sns_client.get_paginator("list_subscriptions_by_topic")
        for page in paginator.paginate(TopicArn=topic_arn):
            for sub in page.get("Subscriptions", []):
                sub_arn = sub.get("SubscriptionArn", "")
                if sub_arn and sub_arn not in ("PendingConfirmation", "Deleted"):
                    try:
                        sns_client.unsubscribe(SubscriptionArn=sub_arn)
                        print(f"Unsubscribed: {sub_arn}")
                    except Exception as e:
                        print(f"Failed to unsubscribe {sub_arn}: {e}")

        # 2. Strip the topic ARN from alarm actions
        for alarm_name in alarm_names:
            try:
                resp = cw_client.describe_alarms(AlarmNames=[alarm_name])
                alarms = resp.get("MetricAlarms", [])
                if not alarms:
                    print(f"Alarm {alarm_name} not found, skipping")
                    continue

                alarm = alarms[0]
                actions = alarm.get("AlarmActions", [])
                new_actions = [a for a in actions if a != topic_arn]

                if len(new_actions) != len(actions):
                    cw_client.put_metric_alarm(
                        AlarmName=alarm["AlarmName"],
                        MetricName=alarm["MetricName"],
                        Namespace=alarm["Namespace"],
                        Statistic=alarm.get("Statistic", "Sum"),
                        Period=alarm["Period"],
                        EvaluationPeriods=alarm["EvaluationPeriods"],
                        Threshold=alarm["Threshold"],
                        ComparisonOperator=alarm["ComparisonOperator"],
                        AlarmActions=new_actions,
                        Dimensions=alarm.get("Dimensions", []),
                        TreatMissingData=alarm.get("TreatMissingData", "missing"),
                    )
                    print(f"Stripped SNS action from {alarm_name}")
                else:
                    print(f"No matching action on {alarm_name}, skipping")
            except Exception as e:
                print(f"Failed to clean alarm {alarm_name}: {e}")

        cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
    except Exception as e:
        print(f"Cleanup error: {e}")
        # Don't fail the stack deletion over cleanup issues
        cfnresponse.send(event, context, cfnresponse.SUCCESS, {})
