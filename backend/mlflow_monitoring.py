
"""
RoadSight AI - MLflow Inference Monitoring

Logs one MLflow run for each successfully saved inspection.
The monitoring operation is deliberately isolated from the prediction
pipeline: an MLflow failure must never prevent a prediction response.
"""

import logging
import os
import time
from datetime import datetime, timezone

import mlflow
from mlflow.tracking import MlflowClient


logger = logging.getLogger(__name__)

MLFLOW_TRACKING_URI = os.getenv(
    "MLFLOW_TRACKING_URI",
    "http://localhost:5000",
)

INFERENCE_EXPERIMENT_NAME = "RoadSight AI - Inference Monitoring"

CLASS_NAMES = {
    0: "longitudinal crack",
    1: "transverse crack",
    2: "alligator crack",
    3: "pothole",
}


def log_inference_run(
    inspection_id: int,
    image_width: int,
    image_height: int,
    detections: list,
    inference_time_ms: float,
) -> str | None:
    """
    Log the results of one successful YOLO inference to MLflow.

    Returns the MLflow run ID when logging succeeds.
    Returns None if MLflow is unavailable or logging fails.
    """

    try:
        client = MlflowClient(
            tracking_uri=MLFLOW_TRACKING_URI
        )

        experiment = client.get_experiment_by_name(
            INFERENCE_EXPERIMENT_NAME
        )

        if experiment is None:
            try:
                experiment_id = client.create_experiment(INFERENCE_EXPERIMENT_NAME)
                experiment = client.get_experiment(experiment_id)
            except Exception:
                # Another worker may create the experiment concurrently.
                experiment = client.get_experiment_by_name(INFERENCE_EXPERIMENT_NAME)
                if experiment is None:
                    raise

        # Count detections belonging to each damage class.
        class_counts = {
            class_name: 0
            for class_name in CLASS_NAMES.values()
        }

        confidence_scores = []

        for detection in detections:
            class_name = detection.get("class_name", "unknown")
            confidence = float(detection.get("confidence", 0.0))

            if class_name in class_counts:
                class_counts[class_name] += 1

            confidence_scores.append(confidence)

        total_detections = len(detections)

        mean_confidence = (
            sum(confidence_scores) / len(confidence_scores)
            if confidence_scores
            else 0.0
        )

        max_confidence = (
            max(confidence_scores)
            if confidence_scores
            else 0.0
        )

        unique_classes = sum(
            1 for count in class_counts.values() if count > 0
        )

        # Create an independent run using MlflowClient.
        # This avoids using MLflow's global fluent active-run state.
        run = client.create_run(
            experiment_id=experiment.experiment_id,
            run_name=f"Inspection {inspection_id}",
            tags={
                "project": "RoadSight AI",
                "task": "road_damage_inference",
                "inspection_id": str(inspection_id),
                "model": "YOLO26s",
                "logged_at_utc": datetime.now(
                    timezone.utc
                ).isoformat(),
            },
        )

        run_id = run.info.run_id

        try:
            parameters = {
                "model": "YOLO26s",
                "model_version": os.getenv("ROADSIGHT_MODEL_VERSION", "unversioned"),
                "git_commit": os.getenv("GIT_COMMIT_SHA", "unknown"),
                "image_width": str(image_width),
                "image_height": str(image_height),
                "inspection_id": str(inspection_id),
                "input_format": "RGB",
            }
            for key, value in parameters.items():
                client.log_param(run.info.run_id, key, value)

            metrics = {
                "inference_time_ms": float(inference_time_ms),
                "total_detections": float(total_detections),
                "mean_confidence": float(mean_confidence),
                "max_confidence": float(max_confidence),
                "unique_classes_detected": float(unique_classes),
                "longitudinal_crack_count": float(
                    class_counts["longitudinal crack"]
                ),
                "transverse_crack_count": float(
                    class_counts["transverse crack"]
                ),
                "alligator_crack_count": float(
                    class_counts["alligator crack"]
                ),
                "pothole_count": float(
                    class_counts["pothole"]
                ),
            }

            for key, value in metrics.items():
                client.log_metric(
                    run.info.run_id,
                    key,
                    float(value),
                )

            client.set_terminated(
                run_id=run_id,
                status="FINISHED",
            )

            logger.info(
                "MLflow inference run logged. "
                "Inspection ID=%s, Run ID=%s",
                inspection_id,
                run_id,
            )

            return run_id

        except Exception:
            # Do not leave a partially logged run marked as successful.
            try:
                client.set_terminated(
                    run_id=run_id,
                    status="FAILED",
                )
            except Exception:
                logger.exception(
                    "Could not mark failed MLflow run: %s",
                    run_id,
                )

            raise

    except Exception:
        logger.exception(
            "MLflow inference logging failed for inspection %s. "
            "The inspection itself remains saved.",
            inspection_id,
        )
        return None

def get_inference_monitoring_summary() -> dict:
    """
    Read inference runs from the RoadSight AI MLflow experiment
    and return dashboard-ready summary statistics.

    This function does not modify any MLflow runs.
    """
    client = MlflowClient(tracking_uri=MLFLOW_TRACKING_URI)

    experiment = client.get_experiment_by_name(
        INFERENCE_EXPERIMENT_NAME
    )

    if experiment is None:
        return {
            "experiment_name": INFERENCE_EXPERIMENT_NAME,
            "total_runs": 0,
            "successful_runs": 0,
            "failed_runs": 0,
            "other_runs": 0,
            "average_inference_time_ms": 0.0,
            "average_confidence": 0.0,
            "total_detections": 0,
            "class_distribution": {name: 0 for name in CLASS_NAMES.values()},
            "recent_runs": [],
        }

    # Fetch every run using pagination.
    runs = []
    page_token = None

    while True:
        page = client.search_runs(
            experiment_ids=[experiment.experiment_id],
            max_results=1000,
            order_by=["attributes.start_time DESC"],
            page_token=page_token,
        )

        runs.extend(page)
        page_token = page.token

        if not page_token:
            break

    class_metric_names = {
        "longitudinal crack": "longitudinal_crack_count",
        "transverse crack": "transverse_crack_count",
        "alligator crack": "alligator_crack_count",
        "pothole": "pothole_count",
    }

    class_distribution = {
        class_name: 0
        for class_name in class_metric_names
    }

    successful_runs = 0
    failed_runs = 0
    other_runs = 0

    inference_times = []
    confidence_values = []
    total_detections = 0
    recent_runs = []

    for run in runs:
        status = run.info.status.upper()
        metrics = run.data.metrics
        tags = run.data.tags
        params = run.data.params

        if status == "FINISHED":
            successful_runs += 1
        elif status == "FAILED":
            failed_runs += 1
        else:
            other_runs += 1

        inference_time = metrics.get("inference_time_ms")
        mean_confidence = metrics.get("mean_confidence", 0.0)
        detection_count = metrics.get("total_detections", 0.0)

        if inference_time is not None and inference_time >= 0:
            inference_times.append(float(inference_time))

        if detection_count > 0:
            confidence_values.append(float(mean_confidence))

        total_detections += int(detection_count)

        for class_name, metric_name in class_metric_names.items():
            class_distribution[class_name] += int(
                metrics.get(metric_name, 0.0)
            )

        start_time = run.info.start_time

        recent_runs.append({
            "run_id": run.info.run_id,
            "run_name": tags.get(
                "mlflow.runName",
                f"Inspection {tags.get('inspection_id', 'Unknown')}",
            ),
            "inspection_id": tags.get("inspection_id"),
            "model_version": params.get("model_version", "unversioned"),
            "git_commit": params.get("git_commit", "unknown"),
            "status": status,
            "start_time": (
                datetime.fromtimestamp(
                    start_time / 1000,
                    tz=timezone.utc,
                ).isoformat()
                if start_time
                else None
            ),
            "inference_time_ms": (
                float(inference_time)
                if inference_time is not None
                else None
            ),
            "mean_confidence": float(mean_confidence),
            "max_confidence": float(
                metrics.get("max_confidence", 0.0)
            ),
            "total_detections": int(detection_count),
            "class_counts": {
                class_name: int(metrics.get(metric_name, 0.0))
                for class_name, metric_name in class_metric_names.items()
            },
        })

    average_inference_time = (
        sum(inference_times) / len(inference_times)
        if inference_times
        else 0.0
    )

    average_confidence = (
        sum(confidence_values) / len(confidence_values)
        if confidence_values
        else 0.0
    )

    return {
        "experiment_name": INFERENCE_EXPERIMENT_NAME,
        "total_runs": len(runs),
        "successful_runs": successful_runs,
        "failed_runs": failed_runs,
        "other_runs": other_runs,
        "average_inference_time_ms": round(
            average_inference_time, 2
        ),
        "average_confidence": round(average_confidence, 4),
        "total_detections": total_detections,
        "class_distribution": class_distribution,
        "recent_runs": recent_runs[:50],
    }
