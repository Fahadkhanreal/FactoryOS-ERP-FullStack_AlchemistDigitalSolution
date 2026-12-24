# FactoryOS — Role-Based Factory ERP & Production Hierarchy System

Full-stack role-based Factory ERP & production hierarchy system with 7-level server-side RBAC, JWT auth, Zod validation, QC defect gate, automated inventory receipts, and audit logging. Built with **Next.js (TypeScript)**, **Express.js**, and **Supabase PostgreSQL**.

## Live Deployment
- **Frontend (Vercel):** https://frontend-yqym.vercel.app
- **Backend API (Railway):** https://factoryos-erp-fullstackalchemistdigitalsolution-production.up.railway.app
- **Health Check:** https://factoryos-erp-fullstackalchemistdigitalsolution-production.up.railway.app/health

## Tech Stack
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Recharts, lucide-react, `@fontsource/barlow`, `@fontsource/barlow-semi-condensed`
- **Backend:** Node.js, Express.js, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `cors`
- **Database:** Supabase PostgreSQL (`pg` connection pool with transactions & indexes)

## Architecture & Workflow
```text
Order Created (Dept Head / CEO) -> Assigned (Line Supervisor) -> Clock In & Output Submitted (Worker)
  -> Approved / Rejected (Line Supervisor) -> QC Inspection: Passed / Rework / Rejected (QC Inspector)
  -> Automatic Finished Goods Stock Receipt (Inventory Manager) -> Live Overview (Plant Manager / CEO)
```
Every mutation writes an immutable entry to `audit_logs`. Unauthorized API requests return **HTTP 403 Forbidden** from the Express backend (not just UI hiding).

## Role-Permission Matrix

| Role | Scope | Key Capabilities |
|---|---|---|
| **Worker** | Own tasks & logs | Clock in/out, submit output, view personal logs & 7-day chart |
| **Line Supervisor** | Assigned line | Assign/reassign orders, approve/reject worker logs (mandatory reason), request raw materials, flag line issues |
| **QC Inspector** | Factory-wide quality gate | Inspect approved batches (`passed + defective = submitted`), mark Passed / Rework / Rejected |
| **Inventory Manager** | Warehouse | Track raw materials & finished goods, approve/decline material requests, stock in/out, view auto QC receipts |
| **Department Head** | Assigned department | Create orders, monitor dept efficiency/QC, resolve escalations, manage worker shifts, export CSV/PDF |
| **Plant Manager** | All departments (read-only orders) | Compare department performance, monitor defects/shortages, resolve escalations, export CSV/PDF |
| **Admin / CEO** | Full unrestricted access | Everything above + manage users/roles/departments/lines/SKUs & view paginated audit logs |

## Demo Login Credentials
Password for all demo accounts: **`Factory@123`**

| Role | Email | Dashboard Route |
|---|---|---|
| Worker | `ali@factoryos.demo` | `/dashboard/worker` |
| Line Supervisor | `sup.a@factoryos.demo` | `/dashboard/supervisor` |
| QC Inspector | `qc@factoryos.demo` | `/dashboard/qc` |
| Inventory Manager | `store@factoryos.demo` | `/dashboard/inventory` |
| Department Head | `head.assembly@factoryos.demo` | `/dashboard/dept-head` |
| Plant Manager | `plant@factoryos.demo` | `/dashboard/plant-manager` |
| Admin / CEO | `ceo@factoryos.demo` | `/dashboard/ceo` |

## Screenshots
*(Add at least 4 screenshots before final submission: Worker, QC/Inventory, Dept Head/Plant Manager, CEO)*
- `docs/screenshots/worker-dashboard.png`
- `docs/screenshots/qc-inventory-dashboard.png`
- `docs/screenshots/dept-head-dashboard.png`
- `docs/screenshots/ceo-dashboard.png`

## Project Structure
```text
FactoryOS/
├── frontend/          # Next.js App Router (TypeScript + Tailwind CSS + Recharts)
├── backend/           # Express.js REST API (TypeScript + Zod + JWT + pg)
└── supabase/
    ├── schema.sql     # Normalized PostgreSQL schema (12 tables + 14 indexes)
    └── seed.sql       # Demo seed script (14 users across all 7 roles)
```

## Local Setup

### 1. Database (Supabase PostgreSQL)
1. Create a Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor.
3. Run [`supabase/seed.sql`](supabase/seed.sql) in the SQL Editor.

### 2. Backend (`backend/`)
```bash
cd backend
cp .env.example .env
# Fill DATABASE_URL (Session pooler URI), JWT_SECRET, and CORS_ORIGIN
npm install
npm run dev
```
Verify: `GET http://localhost:4000/health` -> `{"status":"ok","database":"connected"}`.

### 3. Frontend (`frontend/`)
```bash
cd frontend
cp .env.example .env.local
# Set NEXT_PUBLIC_API_URL=http://localhost:4000
npm install
npm run dev
```
Open `http://localhost:3000/login`.

## Environment Variables

### Backend (Render / Railway)
| Variable | Value |
|---|---|
| `PORT` | `4000` (or platform default) |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Supabase **Session pooler** PostgreSQL URI (`aws-0-...pooler.supabase.com:5432`) |
| `JWT_SECRET` | Strong random secret string |
| `JWT_EXPIRES_IN` | `7d` |
| `CORS_ORIGIN` | Your deployed Vercel URL (e.g. `https://your-app.vercel.app`) |

### Frontend (Vercel)
| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | Your deployed backend URL (e.g. `https://your-backend.onrender.com`) |

## License
Built for the Alchemist Digital Solution Internship Program (Task 5 — FactoryOS).
