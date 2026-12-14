# Security & Risk Control Specification (`SECURITY.md`)

## 1. Threat Model & Core Security Boundaries

1. **Broker Credential & Secret Compromise:**
   - **Control:** Broker passwords, investor passwords, API secrets, and OTPs are **never** stored in PostgreSQL, `.env` committed files, source code, browser `localStorage`, or logs.
   - **Mechanism:** Credentials live exclusively in the OS Credential Manager (Windows Credential Locker via Python `keyring` / DPAPI) or an encrypted local secrets vault, referenced in DB only by opaque `credential_ref`.
2. **Unauthorized or Accidental Live Trading:**
   - **Control:** Every `trading_accounts` row defaults to `is_read_only = true`. Live order execution code paths are disabled until Milestone 8 security sign-off.
   - **Mechanism:**
     - Prominent `DEMO` vs `LIVE` environment banner on every ticket.
     - Explicit confirmation payload (instrument, side, volume, SL/TP, estimated max loss, account ID) + client-generated `idempotency_key` (`UUIDv4`) stored with `UNIQUE` constraint.
     - Redis-backed **Global Kill Switch** checked before every order dispatch (including Trade Copier legs).
3. **AI Data Leakage & Autonomous Trading Risk:**
   - **Control:** Trading history and account details are **never** transmitted to external AI/LLM APIs unless `users.ai_external_consent = true` is explicitly enabled with clear disclosure.
   - **Mechanism:** Redaction middleware strips real account numbers, server usernames, email/PII, and token strings before constructing any LLM payload. AI assistant tools are strictly **read-only** and cannot invoke order placement endpoints.
4. **Injection, Session & Transport Security:**
   - Parameterized SQL only (Spring Data JPA / jOOQ / `psycopg` bound parameters); strict DTO validation (`jakarta.validation` + Pydantic).
   - TLS/HTTPS + WSS in non-localhost deployments; HTTP-only secure session cookies or short-lived JWT + explicit logout & session revocation table.
   - Role-based / least-privilege DB credentials (Python AI read-only assistant uses a dedicated `READ ONLY` PostgreSQL role).
5. **Legal & Intellectual Property Compliance:**
   - Never imitate TradingView or Myfxbook logos, trademarks, or proprietary code/assets.
   - Retain `tradingview/lightweight-charts` Apache-2.0 copyright notice and attribution.
   - Never scrape private Exness/Myfxbook web portals or automate TradingView authenticated endpoints in violation of ToS.

---

## 2. Sensitive Data Redaction Rules

| Field | Storage | Logs / Exports / AI Prompts |
| :--- | :--- | :--- |
| Broker Passwords / API Keys | OS Keyring / Encrypted Vault only | **NEVER logged or exported** |
| MT5 Account Number | SHA-256 hash + masked (`****4821`) | Masked (`****4821`) |
| User Email / Name | Encrypted DB / Access-controlled | Stripped from AI prompts & public exports |
| Order Payloads | `orders` + `audit_events` | Sanitized error codes (no auth headers) |

---

## 3. Security & Risk-Control Checklist (Release Gate)

- [ ] No secrets, tokens, or broker credentials in Git history, `README`, logs, or frontend bundle (verified with REA `audit_release_exposure` & `analyze_javascript_application`).
- [ ] All SQL queries parameterized; read-only DB role enforced for AI research queries.
- [ ] `DEMO` / `LIVE` badge and explicit live-order confirmation tested end-to-end.
- [ ] Idempotency key prevents duplicate orders on double-click or network retry.
- [ ] Kill switch blocks both manual orders and Master → Secondary Trade Copier legs within `<50ms`.
- [ ] Dependency vulnerability scan (`mvn dependency-check` / `pip-audit` / `pnpm audit`) clean of critical CVEs.
- [ ] Database backup & restore verified on TimescaleDB hypertables + Flyway schema.
