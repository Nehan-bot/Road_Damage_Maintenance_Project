# RoadSight AI

RoadSight AI is a road inspection decision-support prototype. It combines image-based road damage detection, an exploratory maintenance-priority estimate, GPS-tagged inspection history, NLP analysis of citizen complaints, and human review workflows.

Model outputs are estimates. A qualified person must verify road conditions and decide what work to schedule. Priority scores and complaint urgency are not engineering safety assessments.

## What is included

- **Image inspection:** YOLO road-damage detection and a Random Forest priority estimate.
- **Complaint analysis:** DistilBERT classifiers estimate damage category and urgency; a rule-based extractor identifies a mentioned location. Location text is not geocoded or verified.
- **Maps:** GPS coordinates are collected only when provided by the device/user. The priority map only plots records with coordinates.
- **Human review:** authorized reviewers can confirm, correct, or flag inspection and complaint records for follow-up. Review outcomes are stored separately from model predictions.
- **Monitoring:** MLflow records inference latency, detection counts, confidence summaries, and model/runtime metadata. These metrics are operational signals, not accuracy measurements.
- **Access control:** OIDC login at the Next.js application boundary. A same-origin server-side proxy signs short-lived internal tokens for FastAPI. FastAPI independently checks roles.
- **Durable deployment:** PostgreSQL stores records; Docker volumes persist PostgreSQL data, uploaded images, and MLflow runs/artifacts.

## Architecture

```text
Browser ── OIDC session ──> Next.js web (public entry point)
                                  │ signed short-lived service token
                                  ▼
                           FastAPI API ── PostgreSQL
                            │        │
                            │        ├── mounted YOLO / priority / NLP artifacts
                            │        ├── persistent uploaded-image volume
                            │        └── MLflow tracking service ── persistent volume
```

Only the web service publishes a host port in Compose. Keep the API, database, and MLflow services on the private Compose network; terminate HTTPS at a trusted reverse proxy or cloud load balancer in production.

## Model artifacts

Trained weights are deliberately not committed. This keeps secrets/data out of source control and avoids very large Git objects. Place the required artifacts in the paths below or set the host directories in `.env`:

```text
experiments/yolo_final/yolo26s_640_final/weights/best.pt
experiments/random_forest/random_forest_priority.joblib
backend/nlp/models/damage_classifier/        # tokenizer/config plus model weights
backend/nlp/models/urgency_classifier/       # tokenizer/config plus model weights
```

The current `.gitignore` excludes model weight files. Obtain artifacts from the project’s approved model store and record their source, version, and checksum in your deployment process. Without YOLO and Random Forest artifacts the API stays unready. NLP can be optional during startup (`NLP_MODELS_REQUIRED=false`), but complaint analysis returns a clear unavailable response until both NLP models load. Set it to `true` when NLP is a required deployment capability.

## Run locally in VS Code

Use Python 3.12 and Node.js 22. The local FastAPI development mode accepts requests without login unless `AUTH_REQUIRED=true`; the Next.js proxy signs a development-only local token. Never use that bypass in a production deployment.

### Backend

From the repository root in PowerShell:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r backend\requirements.txt
$env:UPLOAD_DIR = "$PWD\backend\uploads"
$env:MLFLOW_TRACKING_URI = "http://127.0.0.1:5000"
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

On a fresh database the API creates the schema. Existing local SQLite records remain supported. Local development stores data in `backend/inspection_history.db` and images in `backend/uploads/`.

### MLflow

In a second terminal:

```powershell
python -m mlflow server --host 127.0.0.1 --port 5000 --backend-store-uri sqlite:///mlflow.db --default-artifact-root ./mlartifacts
```

The deployment image pins MLflow to **3.18.0**. Update the pin and deployment image together when adopting a later release; back up the tracking database and artifacts before upgrading.

### Frontend

In a third terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Frontend calls use the same-origin `/api/backend` proxy. For local development the proxy forwards to `http://127.0.0.1:8000` by default. To change it, set `BACKEND_INTERNAL_URL` in the frontend process environment and restart Next.js.

## Deploy with Docker Compose

1. Copy `.env.example` to `.env` and replace every placeholder. Keep `.env` private.
2. Set the OIDC issuer, client ID, and client secret. Register this callback with the identity provider:

   ```text
   https://YOUR_PUBLIC_HOST/api/auth/callback/oidc
   ```

   For local Compose, use `http://localhost:3000/api/auth/callback/oidc`.
3. Generate independent random hexadecimal values for `NEXTAUTH_SECRET`, `INTERNAL_API_SECRET`, and `POSTGRES_PASSWORD` (for example, `python -c "import secrets; print(secrets.token_hex(32))"`). Hex avoids URL parsing problems in the PostgreSQL connection string. Keep secrets in the deployment platform’s secret store rather than a checked-in file.
4. Put the trained artifacts in the expected directories, or set `MODEL_EXPERIMENTS_DIR` and `NLP_MODEL_DIR` to their host locations. Do not commit the model files.
5. Start the stack:

   ```powershell
   docker compose --env-file .env up --build -d
   docker compose ps
   docker compose logs -f api web
   ```

6. Open `http://localhost:3000` locally, or configure HTTPS on the public reverse proxy and update `NEXTAUTH_URL` to the external HTTPS origin.

The default Compose setup uses PostgreSQL 17 and MLflow 3.18.0. It publishes only the web port. Set `WEB_PORT` to a different local port if needed. `NEXT_PUBLIC_MAP_TILE_URL` is a public build-time setting; choose a map tile provider whose usage terms and capacity fit the deployment. The default OpenStreetMap tile endpoint is suitable for development, not a guaranteed production tile service. Configure `ROADSIGHT_FRONTEND_ORIGINS` only when a separate trusted browser origin must call the API; normal deployments use the same-origin proxy.

### OIDC roles

This app accepts a hosted OpenID Connect issuer with standard discovery metadata. Role assignment uses only a provider-verified email (`email_verified: true`) and explicit email allowlists. Accounts without a verified email remain viewers. Configure your provider to return the verified email claim. Role assignment currently uses:

| Allowlist | Role | Capabilities |
| --- | --- | --- |
| `AUTH_ADMIN_EMAILS` | admin | inspect, view, monitor, review, administer |
| `AUTH_REVIEWER_EMAILS` | reviewer | inspect, view, monitor, review records |
| `AUTH_INSPECTOR_EMAILS` | inspector | create inspections and complaints, view own workspace data |
| no allowlist match | viewer | view workspace and submit complaint analysis |

Reviewers and admins can read complaint history. Review updates require reviewer or admin role. Inspection uploads require inspector, reviewer, or admin role. Configure the lists with exact email addresses from the verified OIDC identity. For larger deployments, replace email allowlists with provider group/role claims and document the claim mapping. Enforce MFA and account lifecycle policy in the identity provider.

The Next.js server owns the provider session and keeps provider tokens out of browser JavaScript. It creates a five-minute HS256 token for FastAPI using `INTERNAL_API_SECRET`; both services must have the same value. FastAPI validates issuer, audience, expiry, signature, and role. Production startup fails if the internal signing secret is absent, too short, or still the local default.

## Data, migration, backup, and recovery

- Compose PostgreSQL is the authoritative record store. Local SQLite is for development and preserves the existing project workflow.
- `backend/migrations/` contains the Alembic schema baseline. Compose applies it before starting FastAPI. Never use an automatic destructive downgrade for this baseline.
- Uploaded normalized JPEGs are stored in the persistent `uploads` volume. MLflow metadata and artifacts live in `mlflow_data`.
- Back up the database and both file volumes on a schedule, encrypt copies, store them outside the host, and test restoration. Docker volumes alone are not a backup.

Example database backup and restore from a Bash or Linux shell (substitute your production secret handling and backup location):

```powershell
docker compose exec -T db pg_dump -U roadsight -Fc roadsight > roadsight.dump
docker compose exec -T db pg_restore -U roadsight -d roadsight --clean --if-exists - < roadsight.dump
```

Back up uploaded images and the MLflow volume using your hosting platform’s volume snapshot/export tooling while preserving ownership and permissions. A recovery runbook should restore the database and file volumes from the same backup point, then verify `/ready`, image retrieval, model load state, and MLflow history before reopening traffic. For a single-host Compose setup, use off-host encrypted backups; for production, prefer managed PostgreSQL/object storage with versioning and tested point-in-time recovery.

## Human review and responsible use

Every prediction starts with review status `pending`. Reviewers can record `confirmed`, `corrected`, or `needs_follow_up`, an optional human priority, damage labels, and a note. The original model output remains available for comparison. Complaint urgency and extracted place names are estimates and are not verified ground truth. Do not dispatch crews or declare a road safe solely from model output. Define an operating procedure for urgent reports, reviewer training, audit retention, appeal/correction, and escalation to field inspection.

## Upload and service safeguards

- Maximum request image size defaults to 10 MiB (`MAX_UPLOAD_BYTES`); maximum decoded dimensions default to 40 million pixels (`MAX_IMAGE_PIXELS`). Accepted input formats: JPEG, PNG, WebP. Images are decoded and normalized to JPEG with a random server-side filename.
- Live check: `GET /live` reports that the process is running and does not query dependencies.
- Readiness check: `GET /ready` (also exposed as `/health` for older clients) checks PostgreSQL and required core model availability. Set `NLP_MODELS_REQUIRED=true` to include NLP model readiness.
- Dashboard responses use a server-side aggregate endpoint. Browser requests are same-origin, and API/MLflow/database addresses remain server configuration.
- Configure a reverse proxy with TLS, request body/time limits that match the application, security headers, and rate limiting for authentication, uploads, and NLP routes. For multi-replica operation, use a shared object store for images and MLflow artifacts and a managed tracking backend.

## API overview

- `POST /predict` — authenticated image inference (multipart `file`, optional `latitude` and `longitude`)
- `GET /dashboard/summary`, `GET /inspections`, `GET /inspections/{id}`, `GET /inspections/{id}/image`
- `PATCH /inspections/{id}/review` — reviewer decision
- `POST /api/complaints/analyze` — NLP estimate from complaint text
- `GET /api/complaints`, `PATCH /api/complaints/{id}/review` — reviewer queue and decisions
- `GET /monitoring/inference` — MLflow inference summary
- `GET /live`, `GET /ready`

FastAPI’s interactive API documentation is available at `/docs` on the internal API service. Do not expose it publicly without an access policy.

## Development checks

From the repository root:

```powershell
python -m compileall backend
python -m unittest discover -s backend/tests -p test_api.py -v
cd frontend
npm run lint
npm run build
```

There is no claim that the current models are production validated. Before operational use, evaluate on representative local road data, report per-class precision/recall and calibration, check subgroup and seasonal performance, define thresholds with road engineers, test drift and rollback, and conduct a security/privacy review. Complaint training metrics on the project dataset do not establish performance on real public submissions.
