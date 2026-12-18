# Issue tracker: Linear

Issues and specs for this repo live in Linear. Use the Linear MCP tools (`mcp__linear-server__*`) for all operations.

- Team: Noam Workspace (`NOA`)
- Project: Geo Games. Every issue for this repo goes in this project; the team is shared with other repos.

## Conventions

- **Create an issue**: `save_issue` with `team`, `project`, `title`, `description`. Check `list_issues` for a duplicate first.
- **Read an issue**: `get_issue`, then `list_comments` for the discussion.
- **List issues**: `list_issues` filtered by `project` "Geo Games", plus label or status.
- **Sub-issue**: `save_issue` with `parentId`.
- **Comment**: `save_comment`.
- **Labels**: `save_issue` with `addLabels` / `removeLabels` (never `labels`, which replaces the whole set).
- **Close**: set the status to Done, or Canceled for `wontfix`.

PRs as a request surface: no.

## When a skill says "publish to the issue tracker"

Create a Linear issue in the Geo Games project.

## When a skill says "fetch the relevant ticket"

Read it by identifier (for example `NOA-12`) as in **Read an issue**.

## Wayfinding operations

- **Map**: one issue in the project holding the Notes / Decisions-so-far / Fog body.
- **Child ticket**: a sub-issue of the map.
- **Blocking**: Linear's "blocked by" relation. A ticket is unblocked when every blocker is Done.
- **Frontier**: the map's open sub-issues with no open blocker and no assignee; first in order wins.
- **Claim**: assign to "me" and set In Progress before any work.
- **Resolve**: comment the answer, set Done, then add a pointer to the map's Decisions-so-far.
