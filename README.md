# CloudStack Usage PoC

Small local-only FastAPI + React dashboard for CloudStack VM and domain usage.

## Configure

Edit `backend/.env`:

```env
CLOUDSTACK_API_URL=https://console.zelect.tech/client/api
CLOUDSTACK_API_KEY=your_api_key
CLOUDSTACK_SECRET_KEY=your_secret_key
CLOUDSTACK_USAGE_START_DATE=1970-01-01 00:00:00
```

The API URL is the CloudStack API endpoint, not the browser dashboard URL (`/client/#/dashboard`). `CLOUDSTACK_USAGE_START_DATE` controls the beginning of cumulative usage history; use the CloudStack setup date, or leave it at `1970-01-01` to include all retained records.

## Run the backend

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload --port 8000
```

## Run the frontend

```bash
cd frontend
npm run dev
```

Open http://localhost:3000.
