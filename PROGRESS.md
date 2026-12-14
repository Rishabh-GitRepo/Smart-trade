# Project Progress Log (`PROGRESS.md`)

**Project:** Trade Intelligence Hub (TIH) — 12-Phase Roadmap + Retained MT5 & §9A Trade Copier  
**Deployment Mode:** Native Windows services (PostgreSQL 16/17 + TimescaleDB & Memurai/Redis). Docker optional in Phase 12. No temporary DB fallbacks.

---

## Current Status Summary
- **Active Phase:** Phase 1 — Project Foundation (**In Progress**)
- **Completed in Phase 1:**
  - [x] **Feature 1.1 — Modular Monorepo Structure & Skeletons:** Moved Vite/React prototype into `frontend/`, scaffolded `backend-api/` (Spring Boot 3.4.4, Java 21, Maven) and `python-worker/` (FastAPI + `.venv` + `pytest`).
    - Verified: `frontend` (`tsc -b && vite build` + 4 Vitest tests passed), `backend-api` (`mvn test` 1/1 passed), `python-worker` (`pytest` 1/1 passed).
  - [x] **Feature 1.2 — Native PostgreSQL 16 (+ Flyway) & Redis 7 Wiring:** Installed and started PostgreSQL 16.16 (`tih_db` / `tih_app`) and password-protected Redis 7.0.15 in WSL2 `Ubuntu-24.04` (listening on `127.0.0.1:5432` and `127.0.0.1:6379`); added Flyway migration `V1__foundation_auth.sql` (`users`, `user_sessions`, `audit_events`), strict UTC JDBC/JVM enforcement, and live `/api/health` + `/health` probes.
    - Verified: `backend-api` (`mvn test` 2/2 passed including `DatabaseAndRedisIntegrationTest`), `python-worker` (`pytest` 1/1 passed against live PostgreSQL + Redis).
  - [x] **Feature 1.3 — Authentication, RBAC & Centralized Error Handling:** Implemented JWT + BCrypt auth (`/api/auth/register`, `login`, `refresh`, `logout`, `me`), `TRADER`/`ADMIN` RBAC (`/api/admin/**`), `CorrelationIdFilter` MDC logging, `@RestControllerAdvice` sanitized error handling, immutable `audit_events` logging, and `X-Internal-Token` guard on `python-worker`.
    - Verified: `backend-api` (`mvn test` 3/3 passed including `AuthIntegrationTest` covering 401/403/refresh revocation), `python-worker` (`pytest` 2/2 passed).
- **Next Feature:** **Feature 1.4** — Wire `frontend/` to `/api/health` and `/api/auth`, verify end-to-end frontend↔backend communication, add GitHub Actions CI pipeline, and complete Phase 1 acceptance check.

---

## Reconnaissance & Connectivity Log (2026-12-15)
- **GitHub Discussion #7460 + 12-Phase Spec Sync:** Consolidated into `REQUIREMENTS.md`, `ARCHITECTURE.md`, `DATABASE_DESIGN.md`, and `IMPLEMENTATION_PLAN.md` (with Binance Perps BTC/ETH/SOL in Phase 2, FVG/Killzones in Phase 3, Questionnaire/Risk in Phase 5, Quant/PBO in Phase 7, Market Intelligence in Phase 8, AI in Phase 9, and MT5/Exness + §9A Trade Copier in Phase 10).
- **REA MCP (`rea-agents@7.1.0`, 285 tools):** Verified `guided_workflows`, `inspect_analysis_settings`, `binary_session`, `search_guidance`, `list_unknowns`, and `analyze_javascript_application` on `TradingView/dist`.
- **Host Toolchain:** OpenJDK `21.0.13`, Apache Maven `3.10.1`, Python `3.14.8`, Node.js `v22.23.3`, `pnpm 10.15.0` installed; Git repo initialized in `TradingView/` (root commit `967a1ec`).
- **Native Database Port Verification (2026-12-15):**
  - `127.0.0.1:5432` (PostgreSQL): **CLOSED** (not installed/running).
  - `127.0.0.1:6379` (Redis / Memurai): **CLOSED** (not installed/running).

---

## Blockers Before Writing Phase 1 Backend Code
1. **Native PostgreSQL (`127.0.0.1:5432`):** Must be installed and started with `tih_db` / `tih_app` created (see `README.md`).
2. **Native Memurai / Redis (`127.0.0.1:6379`):** Must be installed and started so Spring Boot & Python Redis checks pass without temporary fallbacks.
