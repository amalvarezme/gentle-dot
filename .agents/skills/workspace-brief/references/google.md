# Read-only Google connector

Ask the user or Workspace administrator to enable Calendar API and Tasks API for an approved OAuth client. Authenticate outside chat using the connector's consent flow and a dedicated profile. Request `https://www.googleapis.com/auth/calendar.events.readonly` and `https://www.googleapis.com/auth/tasks.readonly` only. Verify the selected account and the effective grant using connector configuration/consent information (never a token dump). Do not reuse a broad existing grant. If the connector cannot attest to these scopes, stop. See [Google OAuth scopes](https://developers.google.com/identity/protocols/oauth2/scopes). No connector is bundled or installed by this skill.

| Source | Read operation | Parameters and fields |
| --- | --- | --- |
| Calendar | [Events: list](https://developers.google.com/workspace/calendar/api/v3/reference/events/list) | `calendarId=primary` unless other IDs were explicitly selected; RFC 3339 `timeMin` (today’s midnight, exclusive lower bound on event end) and `timeMax` (next midnight, exclusive upper bound on event start), `singleEvents=true`, `orderBy=startTime`, `showDeleted=false`, `fields=nextPageToken,items(id,summary,start,end,status,htmlLink)` |
| Task lists | [Tasklists: list](https://developers.google.com/workspace/tasks/reference/rest/v1/tasklists/list) | `fields=nextPageToken,items(id,title)` |
| Tasks | [Tasks: list](https://developers.google.com/workspace/tasks/reference/rest/v1/tasks/list) for each selected list | `showCompleted=false`, `showDeleted=false`, `showHidden=false`, `fields=nextPageToken,items(id,title,due,status,webViewLink)`; keep `needsAction` only |

Follow `nextPageToken` until exhausted or declare partial coverage. Do not set a lower due-date cutoff: that can exclude overdue and undated items. Read a task's `due` date from its `YYYY-MM-DD` component, not from a time-zone conversion. Keep calendar all-day end dates exclusive. Use `(calendarId,eventId)` and `(listId,taskId)` as identifiers, not titles. Never fabricate source links. If no connector is authorized, ask the user to supply a minimized, redacted extract for this brief only.
