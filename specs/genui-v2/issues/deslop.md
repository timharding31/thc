# Deslop the effort's diff

Tighten comments, docs, recipe prose, and UI copy introduced on this branch without changing behavior.

## Before you start

Read `~/.claude/skills/deslop/SKILL.md` and follow it.

Scope: only lines introduced on this branch (`git diff main...HEAD`). Leave test fixtures, model prompt strings that tests match on, and strings that other code matches on alone. Leave test deletion to `prune-tests`. Record under `## Comments` any UI element that the interface copy rules would delete but the criteria protect.

If nothing needs changing, record that under `## Comments` and run `git commit --allow-empty -m "deslop: no changes needed"`.

## Comments
