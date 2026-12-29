# HTML Test Report Guide

Every test run — from a single API call to a full cross-service E2E suite — must produce a clean, self-contained HTML report passing `~/.config/ui-gate/ui-gate.mjs`.

## CLI Usage

```bash
# From a JSON file
node ~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs \
  --input /tmp/report-spec.json \
  --out /path/to/scratch/test-report.html

# Or piped via stdin
node ~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs \
  --out /path/to/scratch/test-report.html < /tmp/report-spec.json

# Built-in check
node ~/.agents/skills/strict-engineering-rules/scripts/generate-test-report.mjs --self-test
```

## Validate Before Linking

```bash
node ~/.config/ui-gate/ui-gate.mjs --file /path/to/scratch/test-report.html
node ~/.config/ui-gate/ui-gate.mjs --visual-check /path/to/scratch/test-report.html
```

Keep generated reports in scratch or artifact directories unless the user asks to save them inside a repository.

## Strict Verdict & Secret Redaction Guarantees

- **No false PASS verdicts:** Missing or unknown test `status` defaults to `skip` (never `pass`). Any failed `tests`, `securityChecks`, or `services` item forces verdict `FAIL`; all-`skip`, all-`warn`, or 0-test suites yield `PARTIAL`. An explicit `"verdict": "PASS"` can never override a computed `FAIL` or `PARTIAL`.
- **Automatic secret redaction:** `command`, `request`, `response`, `notes`, and `target` automatically mask `Authorization: Bearer ...`, `Cookie` / `Set-Cookie`, `x-api-key` / `api-key`, PEM private key blocks, and common token prefixes (`sk-`, `ghp_`, `github_pat_`, `glpat-`, `xox*`) to `<REDACTED>` before HTML escaping. Still redact any custom credentials before writing specs.

## Minimal Example (Single API Endpoint)

```json
{
  "title": "GET /api/v1/health Check",
  "project": "orders-api",
  "environment": "local",
  "summary": "Verified the health endpoint returns HTTP 200 and expected JSON.",
  "tests": [
    {
      "id": "API-01",
      "name": "Health endpoint returns ok",
      "category": "api",
      "status": "pass",
      "durationMs": 38,
      "method": "GET",
      "httpStatus": 200,
      "target": "http://127.0.0.1:8000/api/v1/health",
      "command": "curl -i -sS http://127.0.0.1:8000/api/v1/health",
      "response": "{\"ok\":true}"
    }
  ]
}
```

## Full Schema (Cross-Service E2E + Handoff)

```json
{
  "title": "Checkout Flow E2E Verification",
  "subtitle": "Web <-> Orders API <-> Payment Webhook",
  "project": "storefront",
  "environment": "staging",
  "verdict": "PASS",
  "summary": "End-to-end verification across order creation, auth, error handling, and webhook state.",
  "services": [
    { "name": "Orders API", "role": "REST backend", "target": "http://127.0.0.1:8000", "status": "pass" },
    { "name": "Web App", "role": "SPA client", "target": "http://127.0.0.1:5173", "status": "pass" }
  ],
  "howItWorks": {
    "overview": "Authenticated client creates an order; backend validates price server-side and returns checkout URL.",
    "flow": [
      { "step": "Create order", "actor": "Web -> API", "detail": "POST /api/v1/orders with Bearer token." },
      { "step": "Reject bad payload", "actor": "Negative path", "detail": "Empty cart returns HTTP 422." }
    ]
  },
  "tests": [
    {
      "id": "E2E-01",
      "name": "Authenticated order creation succeeds",
      "category": "e2e",
      "status": "pass",
      "durationMs": 214,
      "method": "POST",
      "httpStatus": 201,
      "target": "/api/v1/orders",
      "command": "curl -sS -X POST ...",
      "request": "{\"items\":[{\"sku\":\"SKU-1\",\"qty\":1}]}",
      "response": "{\"id\":\"ord_123\",\"status\":\"pending\"}",
      "notes": "Verified persisted row matches total calculated server-side."
    }
  ],
  "securityChecks": [
    { "check": "Auth required", "status": "pass", "detail": "Unauthenticated POST returned HTTP 401." },
    { "check": "IDOR blocked", "status": "pass", "detail": "Cross-user GET returned HTTP 403." }
  ],
  "notYetVerified": [
    "Live production payment provider settlement"
  ],
  "handoff": {
    "teams": ["Frontend", "QA"],
    "summary": "Consume the new order status enum and display inline 422 errors.",
    "contracts": [
      { "label": "POST /api/v1/orders", "value": "201 { id, status } | 401 | 422 { errors }" }
    ],
    "actions": [
      "Render disabled submit state while request is in flight."
    ]
  }
}
```
