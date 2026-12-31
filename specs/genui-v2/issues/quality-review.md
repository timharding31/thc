# Post-run code quality review of this effort

Review the effort's whole diff from the parent of the first ledger commit to HEAD, simplify structure while preserving behavior, and promote durable lessons out of `specs/genui-v2/`.

## Before you start

Read `~/.claude/skills/thermo-nuclear-code-quality-review/SKILL.md` (read the file directly — it is user-invocable only, so the Skill tool cannot load it) and apply its standards to the effort's full diff. If the file is missing, apply its core stance: be ambitious about structural simplification, hunt for "code judo" moves that make whole branches or layers disappear, preserve behavior exactly, and treat any file crossing 1k lines as a smell.

Also apply these rules:
- The repo's documented standards (`CLAUDE.md`, `.oxlintrc.json`) override the rubric where they disagree.
- Delete before you restructure: dead code, unused options, an abstraction with one implementation, or a helper that the repo, the standard library, or an installed dependency already has.
- Split a file or function by job, never only to get under a line count.
- Fix a defect only if this effort introduced it, with a test that fails without the fix, in its own commit. Record any other defect under `## Comments`.

Closing duties:
1. Keep each restructuring in its own commit whose message references `quality-review`.
2. Record findings judged not worth a code change under `## Comments`.
3. Read `specs/genui-v2/NOTES.md` plus every issue's `## Comments` and `attempts`, and promote each lesson that is true of the repo beyond this effort at the highest level that works:
   1. **Architecture**: make the mistake impossible (one owner, wrong import fails, one source of truth).
   2. **Types**: make the bad state unrepresentable.
   3. **A lint or test whose failure names the fix**: prove it fails on the mistake this effort actually made.
   4. **A line in `CLAUDE.md`**: only for judgment calls and facts nothing can check; keep it to one line or edit an existing line.
   Record under `## Comments` which level each lesson went to, and why a higher one did not work.

If nothing needs changing, record that under `## Comments` and run `git commit --allow-empty -m "quality-review: no changes needed"`.

## Comments
