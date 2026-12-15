# RoadSight AI

RoadSight AI is a full-stack AI/ML portfolio project for road maintenance decision support. It combines image-based road damage detection, an exploratory maintenance-priority estimate, GPS-tagged inspection history, NLP analysis of citizen complaints, human review workflows, model monitoring, and Firebase sign-in for normal users.

**Engineering focus:** computer vision, NLP, explainable operational workflows, human-in-the-loop review, resilient API integration, authenticated web application design, and containerized deployment.

**Status:** research and portfolio prototype. The models are not validated for public-safety decisions.

Model outputs are estimates. A qualified person must verify road conditions and decide what work to schedule. Priority scores and complaint urgency are not engineering safety assessments.

## What is included

- **Image inspection:** YOLO road-damage detection and a Random Forest priority estimate.
- **Complaint analysis:** DistilBERT classifiers estimate damage category and urgency; a rule-based extractor identifies a mentioned location. Location text is not geocoded or verified.
- **Maps:** GPS coordinates are collected only when provided by the device/user. The priority map only plots records with coordinates.
- **Human review:** signed-in users can confirm, correct, or flag inspection and complaint records for follow-up. Review outcomes are stored separately from model predictions.
- **Monitoring:** MLflow records inference latency, detection counts, confidence summaries, and model/runtime metadata. These metrics are operational signals, not accuracy measurements.
- **Access control:** Email/password, Google, and phone sign-in through Firebase Authentication. All authenticated accounts use the same normal-user access level. Next.js verifies Firebase ID tokens, creates an HttpOnly app session, and signs a short-lived internal token for FastAPI. FastAPI independently validates the service token.
- **Durable deployment:** PostgreSQL stores records; Docker volumes persist PostgreSQL data, uploaded images, and MLflow runs/artifacts.

## Architecture

```text
Browser ── Google / Firebase ──> Next.js web (public entry point)
                                  │ HttpOnly Firebase session cookie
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

Use Python 3.12 and Node.js 24.12 or newer. Login is required in development and production. Configure Firebase before starting the web app; the frontend will explain which public settings are missing if they are not set.

### Configure Firebase for local development

1. In Firebase Console, create/select a project and add a **Web app**.
2. Enable **Email/Password**, **Google**, and **Phone** under **Authentication → Sign-in method**.
3. Add `localhost` and each deployed hostname to **Authentication → Settings → Authorized domains**. Phone sign-in uses reCAPTCHA and SMS; for local development, configure Firebase test phone numbers or test from a deployed, authorized domain.
4. Copy the Web app's API key, Auth domain, Project ID, and App ID into `frontend/.env.local` using the `NEXT_PUBLIC_FIREBASE_*` variable names shown in `.env.example`. These values identify the web app; they are not service-account credentials.
5. Set `FIREBASE_PROJECT_ID` if it differs from the public web-app project ID. The server verifies Firebase ID tokens with the project's public signing certificates; a Firebase service-account key is not needed for sign-in.
6. Email/password accounts must verify their email first; phone accounts are verified by SMS. Every signed-in account receives the same normal-user access.

The **Stay signed in** checkbox creates a server session that can last up to 14 days. When it is unchecked, the cookie is browser-session scoped and the server session expires after 8 hours. Signing out clears the HttpOnly session cookie.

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
python -m mlflow server --host 127.0.0.1 --port 5000 --workers 1 --backend-store-uri sqlite:///mlflow.db --default-artifact-root ./mlartifacts
```

Keep this process running while the local backend is running. On Windows, use `--workers 1`; MLflow's multi-process worker startup is not supported reliably there. The deployment image pins MLflow to **3.18.0**, uses the persistent `mlflow_data` Docker volume, and restarts the tracking service after a failure. Update the pin and deployment image together when adopting a later release; back up the tracking database and artifacts before upgrading.

### Frontend

In a third terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Frontend calls use the same-origin `/api/backend` proxy. For local development the proxy forwards to `http://127.0.0.1:8000` by default; Docker Compose sets `BACKEND_INTERNAL_URL=http://api:8000`. Set this value to the API's HTTPS address when the frontend and API are hosted separately.

The landing page's **Get started** button opens a sign-in dialog over the landing page. Email/password, Google, and phone sign-in are available. New email accounts receive a verification email; password reset is also available. Phone login sends an SMS code after reCAPTCHA verification. Every authenticated account has the same normal-user access.

## Deploy with Docker Compose

1. Copy `.env.example` to `.env` and replace every placeholder. Keep `.env` private.
2. Configure the Firebase web app values in `.env`. Enable Email/Password, Google, and Phone sign-in, and add the public hostname under Firebase Authentication's authorized domains.
3. Generate independent random hexadecimal values for `INTERNAL_API_SECRET` and `POSTGRES_PASSWORD` (for example, `python -c "import secrets; print(secrets.token_hex(32))"`). Hex avoids URL parsing problems in the PostgreSQL connection string. Keep secrets in the deployment platform's secret store rather than a checked-in file.
4. Set `FIREBASE_PROJECT_ID` to the same project as the web app. No Firebase service-account credential is needed for token verification.
5. Put the trained artifacts in the expected directories, or set `MODEL_EXPERIMENTS_DIR` and `NLP_MODEL_DIR` to their host locations. Do not commit the model files.
6. Start the stack:

   ```powershell
   docker compose --env-file .env up --build -d
   docker compose ps
   docker compose logs -f api web
   ```

7. Open `http://localhost:3000` locally, or configure HTTPS on the public reverse proxy. Set the Firebase authorized domain to the public hostname.

The default Compose setup uses PostgreSQL 17 and MLflow 3.18.0. It publishes only the web port. Set `WEB_PORT` to a different local port if needed. `NEXT_PUBLIC_MAP_TILE_URL` is a public build-time setting; choose a map tile provider whose usage terms and capacity fit the deployment. The default OpenStreetMap tile endpoint is suitable for development, not a guaranteed production tile service. Configure `ROADSIGHT_FRONTEND_ORIGINS` only when a separate trusted browser origin must call the API; normal deployments use the same-origin proxy.

### Deploy the frontend on Netlify

Netlify can host the Next.js frontend and its server route handlers. It does not run this project's FastAPI model service or the full Docker Compose stack. Use Netlify for the frontend and run FastAPI as an always-on container service with managed PostgreSQL, private durable image storage, and a private MLflow service.

1. Import this Git repository into Netlify and set the **base directory** to `frontend`, the build command to `npm run build`, and the publish directory to `.next`. Netlify sets `NETLIFY` during builds; `next.config.ts` then uses the Next adapter output instead of Docker's standalone output.
2. Add these variables to Netlify's **server-side** environment settings: `BACKEND_INTERNAL_URL=https://api.example.com`, `FIREBASE_PROJECT_ID`, and the same `INTERNAL_API_SECRET` configured on FastAPI. Set the four `NEXT_PUBLIC_FIREBASE_*` client settings as build variables. Never prefix a secret with `NEXT_PUBLIC_`.
3. Configure the API host with the same internal secret, a managed PostgreSQL `DATABASE_URL`, the trained model artifact paths, and the Firebase project ID. Allow the Netlify site to reach the API over HTTPS; keep PostgreSQL and MLflow private to the backend network where possible.
4. Set `MAX_UPLOAD_BYTES=4194304` on the API. The Netlify frontend proxy enforces a fixed 4 MiB image limit plus multipart overhead to stay below Netlify's buffered request limit. `netlify.toml` excludes only non-secret upload and Firebase client configuration keys from secret-value scanning; private credentials such as `INTERNAL_API_SECRET` remain scanned. If you later need larger images, change the upload architecture to direct private object-storage uploads instead of routing image bytes through the frontend function.
5. For uploaded image durability across API restarts or replicas, configure a private S3-compatible bucket with `IMAGE_STORAGE_BACKEND=s3`, `S3_BUCKET`, and a region or endpoint. Prefer the host's IAM role over static access keys. Keep the bucket private, enable versioning/lifecycle and encryption, and back it up. `local` storage uses the persistent Docker `uploads` volume for single-host deployments.
6. For durable MLflow history on production, set `MLFLOW_BACKEND_STORE_URI` to managed PostgreSQL and `MLFLOW_ARTIFACT_ROOT` to a private object-storage URI. The default SQLite metadata and `mlflow_data` volume are for a single Docker host.
7. Add the public Netlify domain to Firebase Authentication's authorized domains, enable each provider you use, and test sign-in and sign-out on the production hostname. Netlify can provision HTTPS for a custom domain after its DNS is pointed to Netlify.

The public landing-page **View Live Damage Heatmap** action opens `/priority-map`, a read-only map built from anonymous shared summaries. Public coordinates are rounded to three decimal places; filenames, account IDs, images, complaint text, and private histories are not returned. Every other map and data mutation endpoint remains behind the signed-in session.

### Firebase authentication and app sessions

Firebase verifies the user's email/password, Google identity, or phone number. Email/password accounts must verify their email address first. The Next.js server verifies the Firebase ID token with the project's public signing certificates and signs an HttpOnly RoadSight session cookie with `INTERNAL_API_SECRET`. The `firebase-admin` package is only the server SDK used to verify Firebase tokens; it does not create an administrator login in this app. FastAPI never trusts a role supplied by browser JavaScript: Next.js signs a short-lived internal token with the verified Firebase UID and the single `inspector` role, and FastAPI verifies that token independently.

Every authenticated account can use the inspection, complaint, history, monitoring, and review features. The Firebase ID token is checked at sign-in; RoadSight sessions last up to 8 hours or 14 days according to the **Stay signed in** option. The Next.js server creates a five-minute HS256 token for FastAPI using `INTERNAL_API_SECRET`; both services must have the same value. FastAPI validates issuer, audience, expiry, signature, and the normal-user role. Production startup fails if the internal signing secret is absent, too short, or still the local default. Firebase account disable/revocation takes effect when the current RoadSight session expires; sign out clears the local session cookie.

## Data, migration, backup, and recovery

- Compose PostgreSQL is the authoritative record store. Local SQLite is for development and preserves the existing project workflow.
- `backend/migrations/` contains the Alembic schema baseline. Compose applies it before starting FastAPI. Never use an automatic destructive downgrade for this baseline.
- Uploaded normalized JPEGs use the persistent `uploads` volume by default, or a private S3-compatible bucket when `IMAGE_STORAGE_BACKEND=s3`. MLflow metadata and artifacts use the persistent `mlflow_data` volume by default and can be pointed at managed PostgreSQL and object storage.
- Back up the database and both file volumes on a schedule, encrypt copies, store them outside the host, and test restoration. Docker volumes alone are not a backup.

Example database backup and restore from a Bash or Linux shell (substitute your production secret handling and backup location):

```powershell
docker compose exec -T db pg_dump -U roadsight -Fc roadsight > roadsight.dump
docker compose exec -T db pg_restore -U roadsight -d roadsight --clean --if-exists - < roadsight.dump
```

Back up uploaded images and the MLflow volume using your hosting platform’s volume snapshot/export tooling while preserving ownership and permissions. A recovery runbook should restore the database and file volumes from the same backup point, then verify `/ready`, image retrieval, model load state, and MLflow history before reopening traffic. For a single-host Compose setup, use off-host encrypted backups; for production, prefer managed PostgreSQL/object storage with versioning and tested point-in-time recovery.

## Human review and responsible use

Every prediction starts with review status `pending`. Signed-in users can record `confirmed`, `corrected`, or `needs_follow_up`, an optional human priority, damage labels, and a note. The original model output remains available for comparison. Complaint urgency and extracted place names are estimates and are not verified ground truth. Do not dispatch crews or declare a road safe solely from model output. Define an operating procedure for urgent reports, review training, audit retention, appeal/correction, and escalation to field inspection.

## Upload and service safeguards

- Maximum request image size defaults to 4 MiB (`MAX_UPLOAD_BYTES`) to fit the Netlify frontend proxy; maximum decoded dimensions default to 40 million pixels (`MAX_IMAGE_PIXELS`). Accepted input formats: JPEG, PNG, WebP. Images are decoded and normalized to JPEG with a random server-side filename.
- Live check: `GET /live` reports that the process is running and does not query dependencies.
- Readiness check: `GET /ready` (also exposed as `/health` for older clients) checks PostgreSQL and required core model availability. Set `NLP_MODELS_REQUIRED=true` to include NLP model readiness.
- Dashboard responses use a server-side aggregate endpoint. Browser requests are same-origin, and API/MLflow/database addresses remain server configuration.
- Configure a reverse proxy with TLS, request body/time limits that match the application, security headers, and rate limiting for authentication, uploads, and NLP routes. For multi-replica operation, use a shared object store for images and MLflow artifacts and a managed tracking backend.

## API overview

- `POST /predict` — authenticated image inference (multipart `file`, optional `latitude` and `longitude`)
- `GET /dashboard/summary`, `GET /inspections`, `GET /inspections/{id}`, `GET /inspections/{id}/image`
- `GET /public/map` — anonymous, read-only, rounded-coordinate map summaries; no write route is exposed
- `PATCH /inspections/{id}/review` — signed-in user review decision
- `POST /api/complaints/analyze` — NLP estimate from complaint text
- `GET /api/complaints`, `PATCH /api/complaints/{id}/review` — complaint history and user decisions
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
