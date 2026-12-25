# m164: a model switch shows no false error

## Why
Owner (2026-12-07): after a switch from a local model (Ollama) to Claude, the chat showed "Claude exited (code 137)" with
the old model's warnings (`unrecognized_model gemma4:latest`, "ANTHROPIC_API_KEY ... is set"). It looked like the switch
did not finish, but it was only the old process that the switch itself stopped.

## What changes
- CON-87: a Claude process the console stops on purpose (a model, engine, mode or account switch, a memory change) sends
  no "exited" note; only a process that ends by itself does. A new process does not show the old one's error lines.
- A switch refused while Claude answers also puts the picker back to the chat's real model.

## Not changing
- No new setting.
