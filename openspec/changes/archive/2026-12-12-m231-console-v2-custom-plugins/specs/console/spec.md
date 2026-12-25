## ADDED Requirements

### Requirement: CON-185 Custom plugins
Settings › Plugins SHALL let the owner add, edit and remove their own plugins: a remote MCP server (HTTPS, or HTTP on this
computer; no sign-in, OAuth, or a token from a named variable), a local MCP server (a program and its arguments as words,
never a shell; names of variables only), or a Claude Code plugin from a marketplace. Each SHALL turn on per project in its
first folder with Claude's CLI at local scope and count as on only after its job ends well. Remove SHALL ask first.

#### Scenario: A remote MCP server for one project
- **WHEN** the owner adds "Docs Server" at `https://mcp.example.com/mcp` with token variable `DOCS_TOKEN` and Enable for this project
- **THEN** the console runs `claude mcp add --scope local --transport http --header "Authorization: Bearer ${DOCS_TOKEN}" docs-server https://mcp.example.com/mcp` in that project's folder
- **AND** its card shows the switch on

#### Scenario: A bad address
- **WHEN** the owner gives `http://mcp.example.com/mcp` or an address with a password
- **THEN** nothing is saved and the form says why
