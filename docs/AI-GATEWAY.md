# The AI Gateway: contract v1

A program on the same computer sends a prompt to the console and gets the text of the answer. The console picks the account and
the model and uses its own Network connection, so the program needs no sign-in and no VPN. Every request is a new chat, text only:
the AI has no tools and sees nothing but this request.

## Before the first request

1. In Settings › AI Gateway, turn on the switch, or run `console gateway on`. It is off after an install. If the port is in use, enter a free port and choose Save port.
2. The token is in a file only your user can read. Settings and `console gateway` show its path, never its value:
   Linux `~/.config/dalan/console/gateway.token`, macOS `~/Library/Application Support/dalan/console/gateway.token`,
   Windows `%APPDATA%\dalan\console\gateway.token`. Use Copy path to copy its path. Read the file for each request, so a new token works at once.
3. The base URL is `http://127.0.0.1:8793/api/v1/ai` (the port is a setting). Use no proxy for it.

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

## Requests with tools: not released

**This part is a plan. No release has it yet:** today the field `profile` gives `400 unknown_field`, and the two reads give `404`.

The owner can make a **profile**: a folder, the tools and commands the AI may use there, and the programs that may use it. A program
sends only its name. No call of this API makes, changes or shows the rules of one, and a request without `profile` stays text only.

```json
{"source": "ArcaneBot", "profile": "code-review", "title": "Review 42", "prompt": "Review merge request 42 …"}
```

- `system_prompt` is added to the engine's own one. It is text and changes no rule.
- Without `engine`, `model` or `effort` those of the profile hold. `timeout_seconds` is then the profile's longest time, which is also the
  most a request may ask for (else `400 invalid_field`).
- The AI is never stopped by a call the profile does not allow: the call is denied, and the AI goes on.
- `result` is the text of the AI's last message, as it is. Treat it as an opinion: a text the AI read can have changed it.
- These requests have their own places and queue, so a long one does not hold up a text request. `request_id`, statuses, cancel,
  `Idempotency-Key` and a restart work as for every request.

| `error.code` | When | What to do |
|---|---|---|
| `unknown_profile` | No profile has this name | Check the name, or ask the owner |
| `profile_off` | The owner turned it off or deleted it | Do not repeat by yourself |
| `source_not_allowed` | The profile does not list this `source` | The owner adds it |
| `folder_missing` | Its folder is gone, or is no longer in a project | The owner fixes the profile |
| `rules_not_enforceable` | This computer or engine cannot enforce the rules (at first everything but Claude on Linux) | The owner looks at Settings › AI Gateway |
| `mcp_server_missing` | An MCP server of the profile is not set up | The owner sets it up |

Each comes with `422` at the `POST`. They are checked again before the start, so a request that waited can end as `failed` with one of
them. A running request ends as `cancelled` with `profile_off` when the owner turns its profile off or deletes it.

**Which profiles may I use?** `GET /api/v1/ai/profiles?source=ArcaneBot`, with the token. `why` is null, `checking` or a code of the
table. A profile of other programs is not in the list.

```json
{"profiles": [{"name": "code-review", "on": true, "ready": false, "why": "folder_missing"}]}
```

**Is this port the console?** `GET /api/v1/ai/proof?nonce=<32 to 64 hex characters>`, without a token, gives `{"proof": "<hex>"}`: the
HMAC-SHA256 of the text `console-gateway-proof-v1:<port>:<nonce>` with the token as its key. Compute it too and compare, with a new
nonce each time, before you send the token: another user of the computer can take the port while the console is off.

## The token

- **Read it** from the token file in your own program, only to build the `Authorization` header. Never print it, log it,
  pass it on a command line, put it in an environment file of a repository or send it to a chat.
- Run your program as the same user as the console. Other users cannot read the file.
- **Replace it** with Settings › AI Gateway › New token, or `console gateway token`. The old token stops at once. A program
  that reads the file for each call needs no restart and no change.
- One token serves every program. `source` is a name, not a proof.

## Choose engine, model, effort and account

| You want | Send |
|---|---|
| Let the console choose | nothing, or `"engine": "auto", "model": "auto"` |
| Claude or Codex | `"engine": "claude"` or `"codex"` |
| One model | `"model": "<name>"`: a name that is on in Settings › Models |
| Cheaper or deeper work | `"effort": "low"` … `"max"` |
| One account | `"account": "<name>"` from `console accounts list` or `console codex-accounts list`, with `engine` when both have the name |

A choice that is not possible is refused with `422` at once. The answer of a read says which `engine` and `model` really ran.

## What to do on an error

| Code | What to do |
|---|---|
| `bad_json`, `invalid_field`, `unknown_field`, `length_required`, `body_too_large`, `unsupported_media_type`, `method_not_allowed` | A fault of your program or a text that is too large. Fix it; do not repeat |
| `unauthorized` | Read the token file again and try once. Repeated wrong tokens give `429` |
| `host_refused`, `browser_refused`, `forwarded_refused` | Call `127.0.0.1` directly: no proxy, no browser, no tunnel |
| `not_found` | A wrong address, or the request is no longer kept. Post it again with a new key if you still need it |
| `idempotency_conflict` | Use one key for one body. Make a new key |
| `unknown_account`, `account_ambiguous`, `account_suspended`, `model_unavailable`, `effort_unsupported`, `text_only_unavailable` | Choose something else, or `auto`; or the owner fixes it in the console |
| `queue_full`, `rate_limited`, `stopping`, `storage_error`, `internal_error` | Wait `Retry-After` seconds (if given) and post again with the **same** key and body |
| `token_unsafe` | The owner makes a new token |
| Connection refused | The console or the gateway is off. Wait and try again with the same key, then tell the user |
| `failed`: `usage_limit`, `not_signed_in`, `network_error`, `engine_not_found` | The owner looks at the account or at Network. Post again later with a **new** key |
| `failed`: `interrupted_by_restart`, `engine_error`, `empty_answer`, `storage_error` | Post again with a **new** key, a limited number of times |
| `failed`: `tool_refused`, `result_too_large` | The prompt asked for a tool, or for too much text. Change the prompt |
| `timeout`: `queue_timeout`, `run_timeout` | Post again with a new key, later or with a larger `timeout_seconds` |
| `cancelled` | Someone stopped it. Do not repeat by yourself |

## A real request

Run on Linux against release 2.245.0, with a Network connection on (`<word>` stands for a random word of the test):

```text
POST /api/v1/ai/requests
Authorization: Bearer <token>
Idempotency-Key: conn-test-<word>

{"source": "ArcaneBot", "title": "Gateway connection test",
 "prompt": "What is 2+3? Answer with the number, a space, then this word: <word>", "effort": "low"}
```

The `request_id` came after 5 ms and the first read said `queued`. About 2 seconds later:

```json
{"request_id": "req_642b1e9847b7b680731117625e94562b", "status": "completed", "result": "5 <word>",
 "engine": "claude", "model": "claude-sonnet-5-6", "error": null, "created_at": "2026-12-27T06:28:09Z",
 "started_at": "2026-12-27T06:28:09Z", "finished_at": "2026-12-27T06:28:11Z"}
```

The same key again gave the same request. The console made a new chat with no tool call. The AI process ran in an empty
folder and talked only to the console's Network proxy. A call with no token or a wrong one gave `401`; a second request
ended as `cancelled`, `cancelled_by_client`.

## A restart of the console

A saved request stays. A `queued` one still waits and runs later. A `running` one ends as `failed`, `interrupted_by_restart`;
it never runs a second time. A final one gives the same answer until it is deleted. While the console is off, calls are
refused by the computer: retry with the same key. This is tested in CI (`tests/console/gateway_test.py`).

## Python, standard library only

The whole client: it sends with an idempotency key, asks with a growing pause, handles errors and a deadline, and cancels
when it gives up.

```python
import json, time, urllib.error, urllib.request, uuid
from pathlib import Path

BASE = "http://127.0.0.1:8793/api/v1/ai/requests"
TOKEN_FILE = Path.home() / ".config/dalan/console/gateway.token"  # macOS, Windows: see above
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))  # never through a proxy


class GatewayError(Exception):
    def __init__(self, code, status=0, retry_after=0):
        super().__init__(f"{code} ({status})" if status else code)
        self.code, self.status, self.retry_after = code, status, retry_after


def call(url, method="GET", body=None, key=None):
    head = {"Authorization": "Bearer " + TOKEN_FILE.read_text().strip()}  # read each time: a new token works
    data = None
    if body is not None:
        data, head["Content-Type"] = json.dumps(body).encode(), "application/json"
    if key:
        head["Idempotency-Key"] = key
    try:
        with HTTP.open(urllib.request.Request(url, data=data, headers=head, method=method), timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try:
            code = json.load(e)["error"]["code"]
        except (ValueError, KeyError, TypeError):
            code = "http_error"
        raise GatewayError(code, e.code, int(e.headers.get("Retry-After") or 0)) from None
    except OSError:  # refused, reset or too slow: the console may be restarting
        raise GatewayError("unreachable") from None


def retrying(url, tries=5, **kw):
    """Safe for a POST only with a key: the same key and body never run twice."""
    pause = 1
    for attempt in range(tries):
        try:
            return call(url, **kw)
        except GatewayError as e:
            temporary = e.code in ("unreachable", "queue_full", "rate_limited", "stopping", "storage_error", "internal_error")
            if not temporary or attempt == tries - 1:
                raise
            time.sleep(e.retry_after or pause)
            pause = min(pause * 2, 30)


def submit(prompt, title=None, key=None, **options):
    """options: system_prompt, engine, model, effort, account, timeout_seconds."""
    body = {"source": "ArcaneBot", "prompt": prompt, **options}
    if title:
        body["title"] = title
    return retrying(BASE, method="POST", body=body, key=key or str(uuid.uuid4()))["request_id"]


def cancel(request_id):
    return retrying(f"{BASE}/{request_id}/cancel", method="POST")


def wait(request_id, deadline=4500):
    """The final answer. After `deadline` seconds (queue and run) the request is cancelled."""
    end, pause = time.monotonic() + deadline, 2
    try:
        while time.monotonic() < end:
            r = retrying(f"{BASE}/{request_id}")
            if r["status"] == "completed":
                return r
            if r["status"] not in ("queued", "running"):
                raise GatewayError(r["error"]["code"])
            time.sleep(pause)
            pause = min(pause * 1.5, 10)
        raise GatewayError("client_timeout")
    except (GatewayError, KeyboardInterrupt) as e:
        if isinstance(e, KeyboardInterrupt) or e.code == "client_timeout":
            cancel(request_id)
        raise


def ask(prompt, title=None, key=None, deadline=4500, **options):
    return wait(submit(prompt, title, key, **options), deadline)["result"]


if __name__ == "__main__":
    try:
        print(ask("Say hello in one short sentence.", "Hello test", effort="low"))
    except GatewayError as e:
        raise SystemExit(f"Gateway: {e}")
```

Give your own key (for example `ticket-42-summary-1`) when your program may restart between the send and the answer.
