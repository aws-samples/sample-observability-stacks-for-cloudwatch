import json
import random
import time
import uuid
from datetime import UTC, datetime
from typing import Any

CATEGORY_SEARCH_TERMS = {
    "Electronics": ["laptop", "phone", "camera", "headphones", "tablet"],
    "Home": ["vacuum", "blender", "lamp", "curtains", "mattress"],
    "Fashion": ["shoes", "jacket", "dress", "sunglasses", "handbag"],
    "Sports": ["tennis racket", "yoga mat", "dumbbells", "running shoes", "bicycle"],
    "Books": ["novel", "cookbook", "textbook", "biography", "comic"],
    "Toys": ["lego", "puzzle", "doll", "board game", "rc car"],
    "Auto": ["dash cam", "car cover", "tire pump", "floor mats", "phone mount"],
}
CATEGORIES = list(CATEGORY_SEARCH_TERMS.keys())


def log_structured(
    level: str,
    service: str,
    action: str,
    correlation_id: str,
    message: str = "",
    **kwargs: Any,
) -> None:
    """Emit a structured JSON log entry."""
    entry = {
        "timestamp": datetime.now(UTC).isoformat(),
        "level": level,
        "service": service,
        "correlation_id": correlation_id,
        "action": action,
        "message": f"[{level.upper()}] {message}" if message else "",
        **kwargs,
    }
    print(json.dumps(entry))


def emit_emf_metric(
    service: str,
    metric_name: str,
    value: float,
    unit: str,
    dimensions: dict[str, str] | None = None,
    **properties: Any,
) -> None:
    """Emit a CloudWatch EMF metric."""
    emf = {
        "_aws": {
            "Timestamp": int(datetime.now(UTC).timestamp() * 1000),
            "CloudWatchMetrics": [
                {
                    "Namespace": "Microservices",
                    "Dimensions": [
                        ["Service"] + (list(dimensions.keys()) if dimensions else [])
                    ],
                    "Metrics": [{"Name": metric_name, "Unit": unit}],
                }
            ],
        },
        "Service": service,
        metric_name: value,
        **properties,
    }
    if dimensions:
        emf.update(dimensions)
    print(json.dumps(emf))


def handler(event: dict, context: Any) -> dict[str, Any]:
    """Search Lambda - marketplace search service."""
    start = time.time()

    user_id = event.get("user_id", f"user-{random.randint(1000, 9999)}")
    correlation_id = event.get("correlation_id", f"corr-{uuid.uuid4().hex[:8]}")
    query = event.get("query", None)
    category = event.get("category", random.choice(CATEGORIES))
    if query is None:
        query = random.choice(CATEGORY_SEARCH_TERMS.get(category, ["search"]))
    # Loose input bounds: truncate overly long strings
    if isinstance(query, str) and len(query) > 500:
        query = query[:500]
    if isinstance(category, str) and len(category) > 100:
        category = category[:100]

    # Variable search latency (30-200ms)
    time.sleep(random.uniform(0.03, 0.20))

    # 1% search timeout/error
    if random.random() < 0.01:
        latency = int((time.time() - start) * 1000)
        log_structured(
            "ERROR",
            "search",
            "search_timeout",
            correlation_id,
            message=f"Search timed out for query '{query}' in category {category}",
            user_id=user_id,
            query=query,
            category=category,
            latency_ms=latency,
        )

        emit_emf_metric(
            "search", "ErrorCount", 1, "Count", dimensions={"Action": "search"}
        )
        return {
            "status": "error",
            "error": "search_timeout",
            "correlation_id": correlation_id,
        }

    # Generate search results
    result_count = random.randint(5, 50)
    results = [
        {
            "product_id": f"prod-{uuid.uuid4().hex[:8]}",
            "score": round(random.uniform(0.5, 1.0), 3),
        }
        for _ in range(min(result_count, 10))
    ]

    latency = int((time.time() - start) * 1000)

    log_structured(
        "INFO",
        "search",
        "search_executed",
        correlation_id,
        message=f"Search completed for '{query}' in {category}: {result_count} results found",
        user_id=user_id,
        query=query,
        category=category,
        result_count=result_count,
        latency_ms=latency,
    )

    emit_emf_metric(
        "search", "SearchCount", 1, "Count", dimensions={"Action": "search"}
    )
    emit_emf_metric(
        "search", "Latency", latency, "Milliseconds", dimensions={"Action": "search"}
    )
    emit_emf_metric(
        "search", "ResultCount", result_count, "Count", dimensions={"Action": "search"}
    )

    return {
        "status": "success",
        "query": query,
        "category": category,
        "result_count": result_count,
        "results": results,
        "correlation_id": correlation_id,
    }
