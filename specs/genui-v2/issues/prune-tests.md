# Prune the effort's tests that guard no behavior

Remove redundant, tautological, or implementation-coupled tests introduced on this branch so the suite stays fast and high-signal.

## Before you start

Read `~/.claude/skills/prune-tests/SKILL.md` and follow it.

Scope: only tests added or changed on this branch (`git diff main...HEAD`). In a file that predates the branch, touch only the branch's tests. When a bad test is the only guard of a behavior that an issue's criteria name, rewrite it against that behavior rather than dropping coverage.

List each test deleted or rewritten under `## Comments` with a one-line reason. If nothing needs pruning, record that under `## Comments` and run `git commit --allow-empty -m "prune-tests: no tests pruned"`.

## Comments
