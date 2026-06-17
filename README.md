# E-SHIELD

Smart adaptive cooling and energy optimization platform for the CoolShift Rapid Forge Buildathon.

## Stack

- Frontend: Next.js, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Zustand, React Hook Form, Zod, axios, xlsx, lucide-react
- Backend: Python 3.11+, FastAPI, Pydantic v2, pandas, numpy, openpyxl, python-multipart, uvicorn

## Frontend

```bash
cd frontend
npm install
npm run build
npm run start -- --hostname 127.0.0.1 --port 3001
```

Open:

```text
http://127.0.0.1:3001
```

## Backend

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8010
```

API base URL:

```text
http://127.0.0.1:8010
```

## Environment

Create `frontend/.env.local` when the backend URL changes:

```text
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8010
```

## Build Checks

```bash
cd frontend
npm run lint
npm run build
```

## API Routes

- `POST /api/upload`
- `GET /api/scenarios`
- `POST /api/optimize`
- `GET /api/results/{scenario_id}`
- `GET /api/summary/{scenario_id}`
- `GET /api/dashboard/{scenario_id}`
- `GET /api/export/{scenario_id}?format=csv|xlsx`
- `GET /api/alerts/{scenario_id}`
