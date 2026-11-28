---
name: extract-codebase-rules
description: Use when the user asks to identify technical constraints or implementation conventions in legacy source code, or to create or update CONSTRAINTS.md or CONVENTIONS.md.
argument-hint: [brief|standard|full]
---

If this skill is used,say:SKILL_EXTR_CODE_RULES_LOADED

## Goal

Summarize the codebase for engineers and agents. Document what changes must preserve and which practices to follow. Record the scope and source evidence for each finding.

## Detail level

Generate each report at one of three detail levels: `brief`, `standard`, or `full`. `brief` is the default.

Take the level from the first positional argument after the skill name.

| Request | Level |
| --- | --- |
| `/extract-codebase-rules` | `brief` |
| `/extract-codebase-rules brief` | `brief` |
| `/extract-codebase-rules standard` | `standard` |
| `/extract-codebase-rules full` | `full` |

- Accept the level in words also, as in "short report" or "full report".
- If the request gives no level, use `brief`.
- If the argument is not `brief`, `standard`, or `full`, stop. Tell the user that the level is unknown and list the three allowed values. Do not select a different level silently.
- When you update an existing document and the request gives no level, keep the level of that document. Detect the level from the entry structure: `Category` and `Rationale` fields show `full`. `Evidence`, `Verification`, `Usage`, or example rows without `Rationale` show `standard`. Only `Category`, `Scope`, `Requirement`, `Rule`, and `Exceptions` show `brief`.

Split the work into two phases.

1. **Extraction.** Inspect the codebase and collect all facts, rules, exceptions, evidence, and links. The detail level does not change this phase. It does not change the depth of the study, the set of detected rules, their IDs, their meaning, or their truth.
2. **Generating.** Present the collected findings at the selected level.

Do not create intermediate files for the extracted findings.

### Generating rules

- Keep the entry headings, for example `C-0003 — Close the listening socket on exit`, the IDs, the index rows, and the sections of the template.
- Keep the original sub-item names, for example `Rule`, `Scope`, and `Evidence`. Do not rename or merge them.
- Show only the sub-items that the selected level includes. See "Sub-items by level".
- Do not change the meaning of a rule, its `Requirement`, or its scope. Do not add new facts during generating or when you convert a document to another level.
- Keep the significant exceptions at every level.
- In `brief` and `standard`, omit a sub-item without useful information. Do not write `Rationale: Not recorded.` — omit `Rationale`. Do not write `Related: Not applicable.` — omit `Related`.
- Keep every Markdown link to a source or another rule correct.
- Keep each sub-item short. `brief` uses the shortest text that keeps the rule complete.

### Sub-items by level

The sections, the metadata (`Date`, `Record Type`, `Evidence`), `Scope`, `Technology versions`, and the index tables are the same at every level. The level changes only the sub-items of each entry and the columns of the gaps table. `Optional` means: show the sub-item when it has content, and omit it when it does not.

Constraints:

| Sub-item | brief | standard | full |
| --- | --- | --- | --- |
| Category | yes | yes | yes |
| Scope | yes | yes | yes |
| Requirement (MUST) | yes | yes | yes |
| Rule | yes | yes | yes |
| Change implications | — | yes | yes |
| Evidence | — | yes | yes |
| Verification | — | yes | yes |
| Exceptions | yes | yes | yes |
| Related | — | optional | yes |
| Rationale | — | — | yes |

Conventions:

| Sub-item | brief | standard | full |
| --- | --- | --- | --- |
| Category | yes | yes | yes |
| Scope | yes | yes | yes |
| Requirement (SHOULD) | yes | yes | yes |
| Rule | yes | yes | yes |
| Usage | — | yes | yes |
| Example from an independent implementation | — | yes | yes |
| Exceptions | yes | yes | yes |
| Related | — | optional | yes |
| Rationale | — | — | yes |

Observations:

| Sub-item | brief | standard | full |
| --- | --- | --- | --- |
| Category | yes | yes | yes |
| Scope | yes | yes | yes |
| Observation | yes | yes | yes |
| Evidence | yes | yes | yes |
| Open question | — | yes | yes |

Known gaps and open questions table:

| Column | brief | standard | full |
| --- | --- | --- | --- |
| ID | yes | yes | yes |
| Uninspected area or conflicting rule IDs | yes | yes | yes |
| Missing evidence | yes | yes | yes |
| Next action | — | yes | yes |

## Files

- Template for technical constraints: `templates/cons.md` (relative to this `SKILL.md`).
- Template for implementation conventions: `templates/conv.md` (relative to this `SKILL.md`).
- Validator: `scripts/validate-codebase-rules.mjs` (relative to this `SKILL.md`).
- CONSTRAINTS.md output: `<repository>/docs/CONSTRAINTS.md`.
- CONVENTIONS.md output: `<repository>/docs/CONVENTIONS.md`.

## Mandatory writing rules

- Write both documents in English. Follow ASD-STE100, Issue 9. Use short sentences and active voice. Preserve code identifiers.
- Describe the current implementation. Use source code as the primary evidence. Use tests, build configuration, documentation, comments, and history to clarify what the code does.
- Cite the source line for each finding and exception. Show the repository path and line number in the link text. Make the target relative to the document, as in `[src/cache.js:42](../src/cache.js#L42)` for a document in `docs/`.
- Give a reason only when a source supports it. Use `Not recorded.` for an unknown rationale. Show `Rationale` only at the `full` level.

## Fixed document contract

Use the matching template as a read-only source. Keep the sections, the entry headings, the IDs, and the index tables in template order. The template shows the `full` level. At `brief` and `standard`, show only the sub-items and gaps columns of the level, in template order. Replace all placeholders in the output. Use LF line endings.

Use this order for `CONSTRAINTS.md`.

1. `# CONSTRAINTS: <Repository name>`
2. `**Date:** YYYY-MM-DD`
3. `**Record Type:** <Agent-Session | Retrospective>`
4. `**Evidence:** <Source files and any supporting tests, build configuration, or history.>`
5. `## Scope`
6. `## Technology versions`
7. `## Constraint index`
8. `## Constraints`
9. `## Observations`
10. `## Known gaps and open questions`

Use this order for `CONVENTIONS.md`.

1. `# CONVENTIONS: <Repository name>`
2. `**Date:** YYYY-MM-DD`
3. `**Record Type:** <Agent-Session | Retrospective>`
4. `**Evidence:** <Source files and any supporting tests, build configuration, or history.>`
5. `## Scope`
6. `## Convention index`
7. `## Conventions`
8. `## Observations`
9. `## Known gaps and open questions`

Set `Date` to the date you create or update the document. Use `Agent-Session` for facts you record during implementation or `Retrospective` for facts you reconstruct from existing code. In `Evidence`, identify the source files and any supporting evidence you used.

- Start `Scope` with a brief conclusion for the codebase. Then state which parts you inspected. Merge entries that describe the same rule.
- **Constraint.** Assign an unused `C-NNNN` ID and set `Requirement` to `MUST`. Cite the check, caller, or dependency that establishes the rule. State what changes if the rule is broken and how to verify it. Include constraints that affect operation, builds, compatibility, or data. One enforced dependency can establish a constraint. If a constraint applies to one part of the codebase, state where it applies and why it matters to the system.
- **Convention.** Assign an unused `V-NNNN` ID and set `Requirement` to `SHOULD`. Include recurring practices that guide future changes. Give at least two examples from independent implementations that serve the same purpose. Cite each example in its table row. State where the practice applies and cite significant exceptions.
- **Observation.** If the evidence shows only an isolated technique, put the finding in `Observations`. Use the document's ID prefix, cite the source, and record the open question.
- Include one index row per rule or observation. Use `None recorded.` for an empty index, rules section, observations section, or gaps section.

### Technology versions

Include frameworks, direct dependencies, runtimes, build tools, and runtime images. Include transitive dependencies that affect the build, runtime, or compatibility. Check dependency manifests, lock files, build settings, CI, and deployment settings.

In each row, give the module and phase in `Scope`. Use separate rows for the build JDK, Java compilation target, and runtime JVM. If the declared range and the resolved version differ, give both values. Cite repository lines for each value in `Evidence`.

Use `Unknown` if the source confirms the component but its version is unknown. Cite that source. Use `None recorded.` when there are no rows. Record conflicts in `Known gaps and open questions`.

## Workflow

Prepare one pair of documents for the repository by default. Work on one document if the user asks for it. Use the paths the user gives. Otherwise, locate the existing repository documents outside the skill directory. Place a new companion beside the existing document. Use the default paths in `docs/` when neither exists.

### Inspect the subsystem

1. Inspect the full codebase. Identify the main modules, entry points, contracts, and build configurations. Trace relevant dependencies, active library versions, upgrade limits, lifecycle, state, and error paths.
2. Compare independent implementations that serve the same purpose. Inspect naming, file layout, and recurring code patterns across modules. Check other modules and configurations for exceptions. Record where each practice applies.
3. Link a constraint and a convention for the same mechanism in both `Related` fields. Record conflicting evidence and uninspected areas in `Known gaps and open questions`.

### Create

Copy each requested template to its output path. Fill the copy with the findings at the selected detail level. Use the index to show the rules and their scope at a glance.

### Update

Apply the matching template at the document's current path. Recheck affected entries and exceptions against the source. Preserve IDs, links between entries, and the document's detail level. Keep the ID when an observation becomes a rule.

Put a replacement ID in `Superseded by`.

## Validation (mandatory)

### Execution

After each change, run the validator bundled with this skill from the target repository root. Replace `<skill-directory>` with the directory that contains this `SKILL.md`. Use the actual document paths. Relative paths resolve from `--repo`.

For one document, pass its path.

```sh
node "<skill-directory>/scripts/validate-codebase-rules.mjs" docs/CONSTRAINTS.md --repo .
```

For the repository's pair of documents, pass both paths to check references between documents.

```sh
node "<skill-directory>/scripts/validate-codebase-rules.mjs" docs/CONSTRAINTS.md docs/CONVENTIONS.md --repo .
```

When you generate at `brief` or `standard`, pass the level to the validator. It assumes the `full` level when you omit `--detail`.

```sh
node "<skill-directory>/scripts/validate-codebase-rules.mjs" docs/CONSTRAINTS.md docs/CONVENTIONS.md --repo . --detail standard
```

### Validation Rules

- The validator checks the title, field and section order, document date, template placeholders, and LF line endings.
- It checks entry and gap IDs, categories, requirements, and index rows. It checks related and replacement IDs against the supplied documents.
- With `--detail`, it checks the sub-item set of each entry, the observation fields, and the gaps table columns against the selected level. In `brief` and `standard` documents, it rejects `Related: Not applicable.`.
- It checks that source links resolve to the stated file and line inside the repository. It requires a source link in each technology version row. For each convention at `standard` and `full`, it requires at least two distinct example rows with source links.

### Completion Requirements

1. Correct validation errors and run the command again until it exits with status 0.
2. Read the cited lines. Confirm that they support each claim and that convention examples are independent. Check index scope, reciprocal links, duplicate rules, and gaps. Review the English text against ASD-STE100.
