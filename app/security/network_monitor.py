import time
from typing import Any

import boto3
import cfnresponse

client = boto3.client("networkmonitor")


def handler(event: dict, context: Any) -> None:
    try:
        props = event["ResourceProperties"]
        monitor_name = props["MonitorName"]
        request_type = event["RequestType"]

        if request_type == "Create":
            client.create_monitor(
                monitorName=monitor_name,
                aggregationPeriod=60,
                tags={"Project": "SecurityOps"},
            )
            resp = client.create_probe(
                monitorName=monitor_name,
                probe={
                    "sourceArn": props["SubnetArn"],
                    "destination": props["Destination"],
                    "destinationPort": int(props["DestinationPort"]),
                    "protocol": "TCP",
                    "packetSize": 56,
                    "tags": {"Project": "SecurityOps", "Target": "VictimInstance"},
                },
            )
            cfnresponse.send(
                event,
                context,
                cfnresponse.SUCCESS,
                {"ProbeId": resp["probeId"]},
                monitor_name,
            )

        elif request_type == "Delete":
            try:
                probes = client.get_monitor(monitorName=monitor_name).get("probes", [])
                for p in probes:
                    client.delete_probe(monitorName=monitor_name, probeId=p["probeId"])
                # Wait for all probes to become INACTIVE before deleting monitor
                for _ in range(120):
                    probes = client.get_monitor(monitorName=monitor_name).get(
                        "probes", []
                    )
                    if (
                        all(p.get("state") == "INACTIVE" for p in probes)
                        or len(probes) == 0
                    ):
                        break
                    time.sleep(5)
                client.delete_monitor(monitorName=monitor_name)
            except Exception as e:
                print(
                    f"Network monitor cleanup failed (best-effort, will not block stack deletion): {e}"
                )
            cfnresponse.send(event, context, cfnresponse.SUCCESS, {}, monitor_name)

        else:
            cfnresponse.send(event, context, cfnresponse.SUCCESS, {}, monitor_name)

    except Exception as e:
        cfnresponse.send(
            event,
            context,
            cfnresponse.FAILED,
            {"Error": str(e)},
            event.get("PhysicalResourceId", "NONE"),
        )
