
import mlflow
from mlflow.tracking import MlflowClient

mlflow.set_tracking_uri("http://127.0.0.1:5000")
client = MlflowClient()

experiment = client.get_experiment_by_name(
    "RoadSight AI - Inference Monitoring"
)

if experiment is None:
    print("Inference monitoring experiment not found.")
    raise SystemExit(1)

# Retrieve all runs and filter inspection IDs in Python.
runs = client.search_runs(
    experiment_ids=[experiment.experiment_id],
    order_by=["attributes.start_time ASC"]
)

selected_runs = []

for run in runs:
    inspection_id = run.data.tags.get("inspection_id", "")

    if inspection_id.isdigit() and 37 <= int(inspection_id) <= 37:
        selected_runs.append(run)

print("\nREPEATED IMAGE COMPARISON")
print("-" * 70)

for run in selected_runs:
    metrics = run.data.metrics

    print(f"\n{run.info.run_name}")
    print("Status:", run.info.status)
    print("Total detections:", metrics.get("total_detections", 0))
    print("Mean confidence:", metrics.get("mean_confidence", 0))
    print("Inference time (ms):", metrics.get("inference_time_ms", 0))

    print("Damage class counts:")

    for name in [
        "longitudinal_crack",
        "transverse_crack",
        "alligator_crack",
        "pothole"
    ]:
        print(
            f"  {name}: "
            f"{metrics.get(name + '_count', 0)}"
        )

print("\nTOTAL MATCHING RUNS:", len(selected_runs))
