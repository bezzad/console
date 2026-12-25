## Why
The owner: the approved design's Plugins page had a section to add plugins by hand. The console had none.

## What Changes
- Settings › Plugins: "Add custom plugin" opens a form: display name, type (Remote MCP server, Local MCP server, Claude
  Code plugin), then the type's fields (address and sign-in; program, arguments and variable names; marketplace source and
  plugin name), a description and "Enable for this project".
- Saved on the PC (`custom_plugins`, at most 30); each turns on per project in its first folder with Claude's own CLI at
  local scope (`claude mcp add --scope local …`, `claude plugin marketplace add` + `claude plugin install --scope local`),
  off with `claude mcp remove` or the folder's `enabledPlugins`. Kept as on (`custom_on`) only when its job ends well.
- "Custom plugins" cards: switch, type, source line, Edit and Remove (asks first; off where it was on).
- Only names of environment variables are kept, never a value; a program runs as separate words, never through a shell;
  an address is HTTPS (HTTP only on this computer) with no user name or password.
