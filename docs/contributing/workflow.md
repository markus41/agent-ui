# Workflow

Branch from `main` in an isolated checkout or worktree and open a pull request
back into `main`. Builds and visual tooling write into the tree, so concurrent
agents must not share a working directory. Use conventional commits and keep
generated `dist/`, `artifacts/`, and `test-results/` output out of commits.

Validate changed behavior with focused checks while developing. Before delivery,
run the applicable [verification lanes](gates.md), including package proofs for
changes to exports or package tooling.

Repository contracts live in [AGENTS.md](../../AGENTS.md); `CLAUDE.md` imports
that file for Claude Code. Edit the contracts once. Keep documentation focused
on durable constraints and repeatable tasks; completed execution recipes belong
in Git history.

See [setup](setup.md), [component authoring](../components/authoring.md), and
[ownership boundaries](boundaries.md) for the next task.
