# Architecture compliance review: <Repository name>

**Date:** YYYY-MM-DD
**Review scope:** <Unstaged changes | Staged changes | All uncommitted changes | Commit | Commit range | Branch changes>
**Base revision:** <Full commit SHA>
**Target revision:** <Full commit SHA | Index | Working tree>

## Summary

| Status | Count |
| --- | --- |
| COMPLIANT | <Number> |
| VIOLATION | <Number> |
| DEVIATION | <Number> |
| CONFLICT | <Number> |
| UNKNOWN | <Number> |
| NOT APPLICABLE | <Number> |
| Total | <Number> |

## Reviewed changes

<Describe the affected components, interfaces, dependencies, and source symbols.>

## Applicable requirements

<!-- Use one row for each requirement that you examined. Write only "None recorded." when you examined no requirement. -->
| Requirement | Document reference | Requirement description | Status | Finding |
| --- | --- | --- | --- | --- |
| <ADR-0007 or C-0003> | [<repository-relative-path>](<relative-document-path>#<heading-anchor>) | <Requirement text from the document.> | <COMPLIANT | VIOLATION | DEVIATION | CONFLICT | UNKNOWN | NOT APPLICABLE> | <ACR-001 or —> |

## Findings

<!-- Use one block for each VIOLATION, DEVIATION, CONFLICT, or UNKNOWN result. Number the blocks ACR-001, ACR-002, and so on. Write only "None recorded." when there is no finding. -->
### ACR-001 — <Short title>

- **Status:** <VIOLATION | DEVIATION | CONFLICT | UNKNOWN>
- **Requirement:** <Requirement identifier>
- **Reference:** [<repository-relative-path>](<relative-document-path>#<heading-anchor>)
- **Evidence:** [<repository-relative-path>:<line-number>](<relative-source-path>#L<line-number>)
- **Observation:** <Describe the observed implementation.>
- **Impact:** <Describe the technical consequence.>
- **Recommended action:** <Describe the corrective action.>

## Limitations

<!-- Use one line for each limitation. Write only "None recorded." when there is no limitation. -->
- <Missing document | Unavailable evidence | Unresolved requirement | Scope restriction>: <Describe the limitation.>

## Conclusion

<NO FINDINGS | FINDINGS PRESENT | INCONCLUSIVE>
