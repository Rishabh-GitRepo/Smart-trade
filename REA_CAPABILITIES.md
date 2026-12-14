# REA Capabilities & Environment Reconnaissance (`REA_CAPABILITIES.md`)

**Inspected Server:** `rea` (`rea-agents@7.1.0`, MCP protocol `2026-07-28`)  
**Catalog Size (Verified via `binary_session`):** `285` MCP tools · `228` CLI commands · `6` MCP prompts  
**Host OS Observed:** Windows 11 (`10.0`, `amd64`), Node.js `v22.23.3`, OpenJDK `21.0.13`, Apache Maven `3.10.1`, Python `3.14.8`, pnpm `10.15.0`

---

## 1. Safe Verification Tests Executed

| Tool / Command Tested | Arguments Used | Observed Result | Verdict |
| :--- | :--- | :--- | :--- |
| `guided_workflows` | `{"action": "list"}` | Returned 6 structured investigation workflows: `investigate_feature`, `compare_application_versions`, `verify_reconstruction`, `trace_crash`, `audit_residual_unknowns`, `prepare_bounded_process_capture`. | **Verified Available** |
| `inspect_analysis_settings` | `{}` | Returned 41 runtime-editable settings & constraints (e.g., `REA_MCP_MAX_RESPONSE_BYTES = 10485760`, `node.parent_heap = 2197815296`, `javascript.max_heap_mb = 1024`, `browser.timeline_retained_bytes = 8388608`). | **Verified Available** |
| `binary_session` | `{"detail": "summary"}` | Returned full host provider capability matrix, unavailable provider reasons, and 285-tool availability surface. | **Verified Available** |
| `search_guidance` | `{"query": "browser electron", "limit": 8}` | Returned 6 ranked documentation sections from `rea-agents@7.1.0` (`SKILL.md`, `runtime-observation.md`, `javascript-applications.md`). | **Verified Available** |
| `list_unknowns` | `{}` | Returned empty deterministic tracking registry (`total: 0`, `offset: 0`). | **Verified Available** |
| `analyze_javascript_application` | `{"input_path": ".../TradingView/dist", "detail": "summary", "semantic_analysis": "structure-only"}` | Analyzed local Vite production bundle cleanly; returned `evidence_id` (`ev_9ed212...`), SHA-256 artifact digest, `rea-analysis-view` projection, `complete-within-view` coverage, and declared limitations. | **Verified Available** |
| Browser Subagent (Public UI Test) | `https://www.tradingview.com/chart/` (unauthenticated) | Loaded public chart (`BATS:AAPL`), switched timeframes (`1D`→`1m`→`5m`→`1h`→`1D`), searched indicator catalog; blocked from adding SMA & zoom/pan by TradingView sign-up walls; HTTP requests logged, WS frame payloads unexposed. | **Partially Available (Auth & WS-frame limits)** |

---

## 2. REA Provider Matrix on Current Windows 11 Host

### Available Providers & Tools (Relevant to TIH)
| Provider / Tool Group | Status on This Host | Relevant Use in TIH | Limitations Observed |
| :--- | :--- | :--- | :--- |
| **`rea-javascript-application` (`analyze_javascript_application`, `analyze_web_bundle`, `inspect_electron_fuses`)** | **Available** | Static analysis of our own frontend Vite/Electron builds, bundle exposure audits, and authorized Electron desktop binaries. | Inert syntax analysis; unexecuted dynamic imports remain unknown; `recover_javascript_sources` (Wakaru) is Linux x64 only. |
| **`rea-cdp-browser` (`list_browser_targets`, `inspect_web_page`, `observe_web_session`, `capture_browser_scenario`, `list_electron_targets`)** | **Available (needs target)** | Observing authorized local web dashboards or loopback CDP (`--remote-debugging-port`) browser/Electron sessions. | Requires user-launched loopback CDP target; `native-literal-resolution` needs `REA_BROWSER_EXECUTABLE`; timeline cap 8 MiB default. |
| **`rea-artifact-graph` (`inspect_artifact`, `extract_artifact`, `audit_release_exposure`)** | **Available** | Inventorying packaged builds/installers and running release exposure audits (e.g., checking for leaked secret markers). | Large inventories should use `detail: "summary"` first. |
| **`rea-dotnet-static` (`inspect_managed_artifact`, `inspect_managed_members`)** | **Available** | Inspecting .NET trading bridges/utilities statically if needed. | Never executes CLR or decompiles C# directly. |
| **`native-ui` / `native-windows` (`observe_native_ui`, `capture_native_ui_scenario`, `sample_windows_process`)** | **Available** | Windows x64 UI Automation observation and read-only process sampling on authorized local tools. | Windows UI Automation addon scope; does not decompile native binaries alone. |
| **Evidence & Tracking (`record_unknown`, `update_unknown`, `export_evidence_bundle`, `verify_reconstruction`)** | **Available** | Tracking unresolved integration questions, verifying clean-room reconstructions against specs. | Persistence is in-memory during session unless exported via `export_evidence_bundle`. |

### Unavailable / Unsupported Providers on This Host
| Tool / Provider | Status | Reason Reported by `binary_session` |
| :--- | :--- | :--- |
| **`ghidra`** | Unavailable (`not_configured`) | Requires **64-bit JDK 25+** (host currently has JDK 21) + Ghidra `>= 12.2` + `GHIDRA_INSTALL_DIR`. |
| **`jadx` / `jeb`** | Unavailable (`provider_missing`) | Missing `jadx-headless-mcp` v0.8.0 JAR (`REA_JADX_MCP_JAR`) / running JEB MCP client. |
| **`ida`** | Unavailable (`not_configured`) | Missing `REA_IDA_MCP_CONFIG`. |
| **`inspect_sqlite_database`** | Unavailable (`provider_unavailable`) | Host runs Node.js `v22.23.3`; REA SQLite inspection requires **Node.js 24.x or 26.x** (`DatabaseSync.limits`). |
| **`hopper` / `kuna` / `gdb` / `rizin` / `pwntools` / `tshark` / `binwalk` / `unblob` / `wakaru` / `sigrok` / `macOS tools`** | Unsupported on `win32` | Linux or macOS host required (or WSL2 for select tools). |

---

## 3. Host Infrastructure Readiness (Pre-Implementation Audit)

| Component | Preferred Stack | Observed Local Status | Required Action Before Phase 2+ |
| :--- | :--- | :--- | :--- |
| **Frontend Toolchain** | React, TypeScript, Tailwind CSS, Lightweight Charts | **Ready:** Node `v22.23.3`, `pnpm 10.15.0`, `lightweight-charts 5.4.0`, Tailwind v4 already running in `TradingView/`. | None (already verified via build & tests). |
| **Java Backend** | Spring Boot + Java 21 | **Ready:** OpenJDK `21.0.13` + Apache Maven `3.10.1` installed (`gradle` not installed → use **Maven**). | Initialize Spring Boot 3.x Maven module. |
| **Quant & MT5 Worker** | Python 3 | **Ready:** Python `3.14.8` installed. | Verify `MetaTrader5` PyPI wheel compatibility with Python 3.14 (may need Python 3.11/3.12 venv if `MetaTrader5` C-extension lacks 3.14 wheels). |
| **Databases & Cache** | PostgreSQL + TimescaleDB, Redis | **Missing locally:** `psql` and `redis-server` not installed on PATH. | Install Docker Desktop (or native Postgres+TimescaleDB & Redis) before Milestone 2. |
| **Containers** | Docker | **Missing locally:** `docker` command not found on PATH. | Install Docker Desktop for Windows to run `docker-compose.yml` stack. |
| **Broker Terminal** | MetaTrader 5 (Exness) | **Not found in standard paths:** `terminal64.exe` not running / not in `Program Files`. | User must install Exness MT5 terminal on Windows for live/demo IPC testing (CSV/HTML report import works without it). |

---

## 4. What REA Is (and Is Not) Used For in TIH
- **Use REA for:** Auditing our own shipped JS bundles (`analyze_javascript_application`, `audit_release_exposure`), verifying local web UI behavior (`observe_web_session` / `capture_browser_scenario`), inspecting authorized local connectors/artifacts, and tracking integration unknowns (`record_unknown`).
- **Do NOT use REA for:** Bypassing TradingView paywalls/auth gates, scraping Exness/Myfxbook private portals, or reverse-engineering MT5/broker binaries against their EULA.
