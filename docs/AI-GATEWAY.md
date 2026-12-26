# The AI Gateway: contract v1

A program on the same computer sends a prompt to the console and gets the text of the answer. The console picks the account and
the model and uses its own Network connection, so the program needs no sign-in and no VPN. Every request is a new chat, text only:
the AI has no tools and sees nothing but this request.

## Before the first request

1. In Settings › AI Gateway, turn on the switch, or run `console gateway on`. It is off after an install. If the port is in use, enter a free port and choose Save port.
2. The token is in a file only your user can read. Settings and `console gateway` show its path, never its value:
   Linux `~/.config/dalan/console/gateway.token`, macOS `~/Library/Application Support/dalan/console/gateway.token`,
   Windows `%APPDATA%\dalan\console\gateway.token`. Use Copy path to copy its path. Read the file for each request, so a new token works at once.
3. The address is `http://127.0.0.1:8793` (the port is a setting). Use no proxy for it.

## Every request

| Header | Value |
|---|---|
| `Authorization` | `Bearer <token>` |
| `Host` | `127.0.0.1:<port>` or `localhost:<port>`, as an HTTP client sends it |
| `Content-Type` | `application/json` (UTF-8), for a `POST` with a body |
| `Content-Length` | needed for a body; chunked bodies are refused |

A request with `Origin`, a `Sec-Fetch-*` header or a header of a proxy (`Forwarded`, `Via`, `X-Forwarded-*`, `X-Dalan-*`,
`X-Tunnel-Proof`) is refused: a web page or a tunnel can never use this API. There is no CORS.

## Make a request

`POST /api/v1/ai/requests`

```json
{
  "source": "ArcaneBot",
  "title": "Summary of ticket 42",
  "prompt": "Summarize this text: …",
  "system_prompt": "You write short summaries in Persian.",
  "engine": "auto",
  "model": "auto",
  "effort": "medium",
  "timeout_seconds": 600
}
```

| Field | | Default | Rule |
|---|---|---|---|
| `source` | required | | The program's name, 1 to 40 characters, with a letter or a digit. The console shows letters and digits only: `arcane-bot` is `ArcaneBot` |
| `prompt` | required | | Text, not empty |
| `title` | optional | first line of the prompt | At most 120 characters |
| `system_prompt` | optional | a short neutral one | Text |
| `engine` | optional | `auto` | `auto`, `claude` or `codex` |
| `model` | optional | `auto` | `auto` or the name of a model that is on in Settings › Models |
| `effort` | optional | `medium` | `low`, `medium`, `high`, `xhigh` or `max`; the model must know it |
| `timeout_seconds` | optional | 600 | Whole number, 10 to 3600: the time of the run only (see Times) |
| `account` | optional | none | The name of one account. When both engines have it, `engine` must say which |

An unknown field, a wrong type or a NUL character is refused. Header `Idempotency-Key` (optional, 1 to 128 visible ASCII
characters): the same `source` and key with the same body give the first request again; nothing new runs.

Answer: `202 Accepted`, with `Location: /api/v1/ai/requests/<request_id>`; `200` for a repeated key.

```json
{"request_id": "req_5f0c1e7a9b3d4c2e8f6a1b0d9c8e7f6a", "status": "queued"}
```

When this answer comes, the request is saved on disk and goes on after a restart.

## Read a request

`GET /api/v1/ai/requests/{request_id}` → `200`

```json
{
  "request_id": "req_5f0c1e7a9b3d4c2e8f6a1b0d9c8e7f6a",
  "status": "completed",
  "result": "…",
  "engine": "claude",
  "model": "claude-sonnet-5-6",
  "error": null,
  "created_at": "2026-12-26T09:00:00Z",
  "started_at": "2026-12-26T09:00:01Z",
  "finished_at": "2026-12-26T09:00:09Z"
}
```

| Status | Meaning | `result` | `error` |
|---|---|---|---|
| `queued` | It waits for a place or for room on an account | null | null |
| `running` | The AI works | null | null |
| `completed` | Done | the final answer | null |
| `failed` | It did not work | null | code and message |
| `cancelled` | The program or the owner stopped it | null | code and message |
| `timeout` | One of the two times ended | null | code and message |

The last four are final and never change. `engine` and `model` are null until the console has chosen; `model` is then the one that
really runs. A field with no value is `null`, never missing. `result` is only the AI's final text, with no messages of tools or of the system.

Ask every 2 seconds or less often.

## Cancel a request

`POST /api/v1/ai/requests/{request_id}/cancel`, no body → `200` with the same JSON as a read. A queued request never runs; a
running one is stopped. A request that is already final stays as it is, so read `status` in the answer.

## Errors

A refused call: `{"error": {"code": "queue_full", "message": "…"}}`. Use `code`; `message` is for people and may change.

| HTTP | `code` |
|---|---|
| 400 | `bad_json`, `invalid_field`, `unknown_field` |
| 401 | `unauthorized` |
| 403 | `host_refused`, `browser_refused`, `forwarded_refused` |
| 404 | `not_found` (also a request that is no longer kept) |
| 405 | `method_not_allowed` |
| 409 | `idempotency_conflict`: this key came before with another body (other fields or values; the order of the fields does not count) |
| 411 | `length_required` |
| 413 | `body_too_large` |
| 415 | `unsupported_media_type` |
| 422 | `unknown_account`, `account_ambiguous`, `account_suspended`, `model_unavailable`, `effort_unsupported`, `text_only_unavailable` |
| 429 | `queue_full`, `rate_limited`, with `Retry-After` in seconds |
| 500 | `internal_error` |
| 503 | `storage_error`, `token_unsafe` (other users can read the token file), `stopping`, with `Retry-After` |

`error.code` of a request that ended:

| Status | `error.code` |
|---|---|
| `failed` | `interrupted_by_restart`, `usage_limit`, `account_suspended`, `model_unavailable`, `not_signed_in`, `text_only_unavailable`, `tool_refused`, `network_error`, `engine_not_found`, `engine_error`, `empty_answer`, `result_too_large`, `storage_error` |
| `timeout` | `queue_timeout`, `run_timeout` |
| `cancelled` | `cancelled_by_client`, `cancelled_by_owner`, `gateway_off` |

`auto` takes Claude. It takes Codex only when the owner sets `console gateway gateway_codex_auto true`, or `model` is a Codex model. On Windows Codex is not available here (`text_only_unavailable`).

The console never runs a request a second time. To try again, post it again with a **new** `Idempotency-Key`.

## Times and limits

`timeout_seconds` counts from `running`. The time in the queue has a limit of its own, counted from the `POST` and also while the
console is off. The owner can change every number (`console gateway KEY VALUE`):

| Limit | Default |
|---|---|
| Time in the queue | 3600 s |
| Largest `timeout_seconds` | 3600 s |
| Body of a request | 512 KB |
| Answer | 1024 KB |
| Requests that wait | 20 |
| Requests that run at once | 1 |
| New requests per minute | 30 |
| Other calls per minute | 600 |
| Wrong tokens per minute, then 429 | 10 |
| A finished request is kept | 24 hours, at most 500 of them |

After that a read gives `404`. The chat stays in the console until the owner deletes it.

## Changes of this contract

In v1 a field or an error code may be added; none is removed or gets another meaning. Ignore a field you do not know, and treat an
unknown `error.code` like `engine_error`. Anything else becomes `/api/v2`.

## Python, standard library only

```python
import json, time, urllib.request, uuid
from pathlib import Path

BASE = "http://127.0.0.1:8793/api/v1/ai/requests"
TOKEN_FILE = Path.home() / ".config/dalan/console/gateway.token"
http = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # never through a proxy

def call(url, body=None, headers=None):
    head = {"Authorization": "Bearer " + TOKEN_FILE.read_text().strip(), **(headers or {})}
    data = None
    if body is not None:
        data, head["Content-Type"] = json.dumps(body).encode(), "application/json"
    with http.open(urllib.request.Request(url, data=data, headers=head), timeout=30) as r:
        return json.load(r)

def ask(prompt, title):
    made = call(BASE, {"source": "ArcaneBot", "title": title, "prompt": prompt}, {"Idempotency-Key": str(uuid.uuid4())})
    while True:
        r = call(f"{BASE}/{made['request_id']}")
        if r["status"] == "completed":
            return r["result"]
        if r["status"] not in ("queued", "running"):
            raise RuntimeError(r["error"]["code"])
        time.sleep(2)
```
