## ADDED Requirements

### Requirement: CON-156 Chat cards with Pin and Archive, and the app filter by Search
Each card of the chat list SHALL hold its own Pin and Archive actions; pinned chats SHALL come first, kept by the console
for every device (`POST /api/sessions/pin`). The app filter SHALL sit beside the Search field and keep only the chats of
the picked app.

#### Scenario: Pin a chat
- **WHEN** the owner pins a chat from its card
- **THEN** it comes first in the list, also after a reload and on another device

#### Scenario: Filter by app
- **WHEN** the owner picks an app in the filter beside Search
- **THEN** only the chats that app made are listed, and the pick stays in this browser
