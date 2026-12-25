# m169: a local model gets a small prompt

## Why
Owner (2026-12-07): after an account hit its limit, the owner sent "hi" to a local Ollama model. After about 2 hours
there was no answer, the CPU was full and the mouse froze.

Measured with a fake server: every request Claude Code sends has about 120 KB (30k+ tokens): 35 tool definitions
(74 KB, MCP plugins included), the skills list, CLAUDE.md and memory. A local model on a CPU needs many minutes only to
read that, and Claude Code retries. With `claude --bare` the request is 4 to 17 KB.

## What changes
- CON-90 (new): a local model runs Claude Code with `--bare`: no plugins, MCP servers, skills, hooks, auto-memory or
  CLAUDE.md; only a few built-in tools. The console's own settings (deny rules, other folders) and its system prompt
  (end marker, the owner's memory) still go with it. A Claude account is not changed.

## Not changing
- A long session moved to a local model still sends its whole history (see the future trimmed hand-off idea).
