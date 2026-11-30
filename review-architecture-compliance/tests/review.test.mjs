import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';
process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = 'Review Test';
process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = 'test@example.invalid';

const skill = fileURLToPath(new URL('../', import.meta.url));
const statuses = ['COMPLIANT', 'VIOLATION', 'DEVIATION', 'CONFLICT', 'UNKNOWN', 'NOT APPLICABLE'];
const adr = 'docs/adr/0007-cache.md';
const adrText = (title, status) => `# ${title}

**Status:** ${status}
**Date:** 2026-11-01
**Record Type:** Agent-Session
**Evidence:** Agent Session

## Context

The service reads the same values many times.

## Decision

The cache stores values in memory. Do not use an external cache.

## Implementation Commit

- https://github.com/example/review/commit/0123456789abcdef0123456789abcdef01234567
`;
const documents = {
  [adr]: adrText('ADR-0007: Shared cache', 'Accepted'),
  'docs/adr/0003-local-storage.md': adrText('ADR-0003: Local storage', 'Superseded by ADR-0007'),
  'docs/ARCHITECTURE.md': `# ARCHITECTURE: Cache

## Overview

The service caches values.

## System components

The API reads the cache.

\`\`\`sh
## Not a heading
\`\`\`

## Startup and execution

The service must read the port from the environment variable \`PORT\`.

## Interfaces

The API has one endpoint.

## Interfaces

The worker has one queue.
`,
  'docs/CONSTRAINTS.md': `# CONSTRAINTS: Cache

## Constraints

### C-0003 — Close the cache on exit

- **Rule:** The service must close the cache before it stops.

### C-0004 — Keep one cache instance

- **Rule:** The service must keep one cache instance.
`,
  'docs/CONVENTIONS.md': `# CONVENTIONS: Cache

## Conventions

### V-0002 — Name cache keys in lower case

- **Rule:** Name cache keys in lower case.
`,
};
const source = "export const cache = new Map();\nexport function reset() { cache.clear(); }\nexport const KEY = 'value';\n";
const changed = "import { createClient } from 'redis';\nexport const cache = createClient();\nexport function reset() { cache.clear(); }\nexport const KEY = 'VALUE';\nexport function close() {}\n";
const evidence = n => `[src/cache.mjs:${n}](src/cache.mjs#L${n})`;
const reference = (path, anchor) => `[${path}](${path}#${anchor})`;
const adrReference = reference(adr, 'decision');
const violation = {
  title: 'External cache client', status: 'VIOLATION', requirement: 'ADR-0007', reference: adrReference,
  description: 'The cache stores values in memory.', evidence: evidence(2),
  observation: 'The change creates the cache with an external client.', impact: 'The cache leaves the process memory.',
  action: 'Remove the external client or update the ADR.',
};
const deviation = {
  title: 'Upper case cache key', status: 'DEVIATION', requirement: 'V-0002',
  reference: reference('docs/CONVENTIONS.md', 'v-0002--name-cache-keys-in-lower-case'),
  description: 'Name cache keys in lower case.', evidence: evidence(4),
  observation: 'The change sets the key to an upper case value.', impact: 'Cache keys are not uniform.',
  action: 'Use a lower case value.',
};
const unknown = {
  title: 'Cache close', status: 'UNKNOWN', requirement: 'C-0003', reference: reference('docs/CONSTRAINTS.md', 'c-0003--close-the-cache-on-exit'),
  description: 'The service closes the cache before it stops.', evidence: 'Not available. The test results are not in the repository.',
  observation: 'The change adds a close function. Its test is not available.', impact: 'A leak at shutdown is possible.',
  action: 'Supply the test results.',
};
const conflict = {
  title: 'Cache location', status: 'CONFLICT', requirement: 'ADR-0007, C-0003', reference: `${adrReference}, ${unknown.reference}`,
  description: 'The ADR permits one cache. The constraint requires two.', evidence: 'Not applicable. The documents disagree.',
  observation: 'The documents give different cache counts.', impact: 'The change cannot satisfy both documents.',
  action: 'Select one requirement.',
};
const compliant = {
  requirement: 'C-0004', reference: reference('docs/CONSTRAINTS.md', 'c-0004--keep-one-cache-instance'),
  description: 'Keep one cache instance.', status: 'COMPLIANT', finding: '—',
};
const notApplicable = {
  requirement: 'Startup and execution', reference: reference('docs/ARCHITECTURE.md', 'startup-and-execution'),
  description: 'The service reads the port from `PORT`.', status: 'NOT APPLICABLE', finding: '—',
};
const rowOf = (finding, i) => {
  const { description, status, requirement, reference: link } = finding;
  return { description, status, requirement, reference: link, finding: `ACR-${String(i + 1).padStart(3, '0')}` };
};

function report({ scope = 'All uncommitted changes', base, target = 'Working tree', rows, findings = [violation, deviation], limitations = 'None recorded.', conclusion } = {}) {
  rows ??= [...findings.map(rowOf), compliant, notApplicable];
  const count = status => rows.filter(row => row.status === status).length;
  const open = rows.some(row => ['VIOLATION', 'DEVIATION', 'CONFLICT'].includes(row.status));
  conclusion ??= open ? 'FINDINGS PRESENT' : count('UNKNOWN') || !rows.length ? 'INCONCLUSIVE' : 'NO FINDINGS';
  const blocks = findings.map((finding, i) => [
    `### ACR-${String(i + 1).padStart(3, '0')} — ${finding.title}`, '',
    `- **Status:** ${finding.status}`,
    `- **Requirement:** ${finding.requirement}`,
    `- **Reference:** ${finding.reference}`,
    `- **Evidence:** ${finding.evidence}`,
    `- **Observation:** ${finding.observation}`,
    `- **Impact:** ${finding.impact}`,
    `- **Recommended action:** ${finding.action}`,
  ].join('\n')).join('\n\n');
  return `# Architecture compliance review: Cache

**Date:** 2026-11-29
**Review scope:** ${scope}
**Base revision:** ${base}
**Target revision:** ${target}

## Summary

| Status | Count |
| --- | --- |
${statuses.map(status => `| ${status} | ${count(status)} |`).join('\n')}
| Total | ${rows.length} |

## Reviewed changes

The change replaces the in-memory cache with an external client in \`src/cache.mjs\`.

## Applicable requirements

${rows.length ? `| Requirement | Document reference | Requirement description | Status | Finding |
| --- | --- | --- | --- | --- |
${rows.map(row => `| ${row.requirement} | ${row.reference} | ${row.description} | ${row.status} | ${row.finding} |`).join('\n')}` : 'None recorded.'}

## Findings

${findings.length ? blocks : 'None recorded.'}

## Limitations

${limitations}

## Conclusion

${conclusion}
`;
}

function fixture(t, { without = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), `${basename(skill)}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(dir, 'target repository');
  const installed = join(dir, 'installed skill');
  for (const name of ['scripts', 'templates']) cpSync(join(skill, name), join(installed, name), { recursive: true });
  mkdirSync(repo);
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', '--initial-branch=main');
  git('config', 'commit.gpgsign', 'false');
  const write = (path, content) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), content);
  };
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'Fixture change');
    return git('rev-parse', 'HEAD');
  };
  for (const [path, content] of Object.entries(documents)) if (!without.includes(path)) write(path, content);
  write('src/cache.mjs', source);
  write('src/cache keys.mjs', 'export const keys = [];\n');
  const base = commit();
  const validate = (...args) => spawnSync(process.execPath, [join(installed, 'scripts/validate-review.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  // Writes the report outside the repository and validates it against the repository.
  const check = (text, code = 0, pattern = /PASS: report structure and references/) => {
    const file = join(dir, 'report.md');
    writeFileSync(file, text);
    const result = validate(file, '--repo', repo);
    assert.ifError(result.error);
    assert.equal(result.status, code, result.stdout + result.stderr);
    assert.match(result.stdout + result.stderr, pattern);
    return result;
  };
  return { dir, repo, git, write, commit, base, validate, check };
}

function expect(result, code, pattern) {
  assert.ifError(result.error);
  assert.equal(result.status, code, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, pattern);
}

// Names the failing case in the error message.
function attempt(label, run) {
  try {
    run();
  } catch (error) {
    throw new Error(`${label}\n${error.message}`);
  }
}

// Each case replaces the first `before` text with `after` text and expects the exit code and the message.
function mutations(f, text, cases) {
  for (const [before, after, code, message] of cases) {
    assert.ok(text.includes(before), before);
    attempt(`${before}  -->  ${after}`, () => f.check(text.replace(before, after), code, message));
  }
}

test('validates a report for each review scope and target revision', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  for (const scope of ['All uncommitted changes', 'Unstaged changes']) f.check(report({ base: f.base, scope }));
  const result = f.check(report({ base: f.base }));
  assert.match(result.stdout, /NOTE: .*does not show that the implementation complies with the architecture/);
  assert.doesNotMatch(result.stdout, /PASS: (?!report)/);

  // The working tree has 5 lines. The index and the base commit have 3 lines.
  const one = { findings: [violation] };
  const staged = { ...one, scope: 'Staged changes', target: 'Index' };
  f.check(report({ base: f.base, ...one }).replace(evidence(2), evidence(5)));
  f.check(report({ base: f.base, ...staged }).replace(evidence(2), evidence(5)), 1, /Report: source line is outside the file: src\/cache\.mjs:5/);
  f.check(report({ base: f.base, ...staged }));
  f.check(report({ base: f.base, ...staged, target: 'Working tree' }), 1, /requires Target revision Index/);
  f.git('add', 'src/cache.mjs');
  f.check(report({ base: f.base, scope: 'Staged changes', target: 'Index' }));

  f.write('src/extra.txt', 'x\n');
  const head = f.commit();
  f.check(report({ base: f.base }), 1, /requires Base revision HEAD/);
  for (const scope of ['Commit', 'Commit range', 'Branch changes']) f.check(report({ base: f.base, target: head, scope }));
  f.check(report({ base: f.base, target: head }), 1, /requires Target revision Working tree/);
  for (const target of ['Working tree', 'Index']) f.check(report({ base: f.base, scope: 'Commit', target }), 1, /requires Target revision to be a full commit SHA/);
  f.write('src/extra.txt', 'y\n');
  const latest = f.commit();
  f.check(report({ base: f.base, target: latest, scope: 'Commit' }), 1, /requires Base revision to be a parent of the target commit/);
  f.check(report({ base: latest, target: head, scope: 'Commit range' }), 1, /requires Base revision to be an ancestor/);
  f.check(report({ base: head, target: head, scope: 'Branch changes' }), 1, /requires Base revision to be an ancestor/);
  f.check(report({ base: f.base.toUpperCase(), target: head.toUpperCase(), scope: 'Commit' }));
});

test('checks the command line, the scope, and the revision format', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base });
  const file = join(f.dir, 'report.md');
  writeFileSync(file, text);
  expect(f.validate(file, '--help'), 0, /Usage: node validate-review\.mjs/);
  expect(f.validate(file, '--unknown'), 2, /option/i);
  expect(f.validate(file, '--repo'), 2, /option|value/i);
  expect(f.validate(), 2, /Provide one report file/);
  expect(f.validate(join(f.dir, 'missing.md'), '--repo', f.repo), 1, /Report does not exist/);
  expect(f.validate(file, '--repo', f.dir), 2, /Repository not found/);
  expect(f.validate(file, '--repo', f.repo), 0, /PASS/);

  mutations(f, text, [
    ['**Review scope:** All uncommitted changes', '**Review scope:** Diff', 1, /Invalid Review scope: Diff/],
    ['**Review scope:** All uncommitted changes', '**Review scope:** all uncommitted changes', 1, /Invalid Review scope/],
    [`**Base revision:** ${f.base}`, `**Base revision:** ${f.base.slice(0, 7)}`, 1, /Base revision must be a full commit SHA/],
    [`**Base revision:** ${f.base}`, '**Base revision:** main', 1, /Base revision must be a full commit SHA/],
    [`**Base revision:** ${f.base}`, '**Base revision:** 0123456789abcdef0123456789abcdef01234567', 1, /Revision is not a commit/],
    ['**Target revision:** Working tree', '**Target revision:** HEAD', 1, /Target revision must be a full commit SHA, Index, or Working tree/],
    ['**Target revision:** Working tree', '**Target revision:** Index', 1, /requires Target revision Working tree/],
  ]);
});

test('validates a saved report from its own directory and an unsaved report from the repository root', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base });
  f.write('ARCHITECTURE-COMPLIANCE-REVIEW.md', text);
  expect(f.validate('ARCHITECTURE-COMPLIANCE-REVIEW.md', '--repo', f.repo), 0, /PASS/);
  const nested = text.replace(/\]\((src\/|docs\/)/g, '](../$1');
  f.write('reviews/report.md', nested);
  expect(f.validate('reviews/report.md', '--repo', f.repo), 0, /PASS/);
  f.check(nested, 1, /Report: Link does not match the repository path/);
  f.write('reviews/report.md', text);
  expect(f.validate('reviews/report.md', '--repo', f.repo), 1, /Report: Link does not match the repository path/);
});

test('keeps the base revision as the baseline when the scope changes a document', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const before = readFileSync(join(f.repo, adr), 'utf8');
  const original = report({ base: f.base });
  f.write(adr, `${before}\n## Notes\n\nThe cache can use an external cache.\n`);
  f.check(original, 1, /docs\/adr\/0007-cache\.md changed in the reviewed scope/);
  f.check(original.replaceAll(`${adr}#decision)`, `${adr}#notes)`), 1, /Report: document has no heading "notes"/);
  const limitation = '- Unresolved requirement: `docs/adr/0007-cache.md` changed in the reviewed changes. ACR-001 uses the base revision.';
  f.check(report({ base: f.base, limitations: limitation }));

  // A document that the scope adds is not in the baseline.
  f.write('docs/adr/0009-events.md', adrText('ADR-0009: Event log', 'Accepted'));
  const added = { findings: [violation], rows: [rowOf(violation, 0), {
    requirement: 'ADR-0009', reference: reference('docs/adr/0009-events.md', 'decision'),
    description: 'Store events in a log.', status: 'NOT APPLICABLE', finding: '—',
  }] };
  const fresh = '- Unresolved requirement: `docs/adr/0009-events.md` is new in the reviewed changes.';
  f.check(report({ base: f.base, ...added, limitations: limitation }), 1, /docs\/adr\/0009-events\.md changed in the reviewed scope/);
  f.check(report({ base: f.base, ...added, limitations: `${limitation}\n${fresh}` }));
});

test('reports a missing document as a limitation, not as a violation', t => {
  const f = fixture(t, { without: ['docs/CONSTRAINTS.md', 'docs/CONVENTIONS.md'] });
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base, findings: [violation], rows: [rowOf(violation, 0)] });
  const limitations = '- Missing document: `CONSTRAINTS.md` is not in the base revision.\n- Missing document: `docs/CONVENTIONS.md` is not in the base revision.';
  f.check(text, 1, /Limitations: name CONSTRAINTS\.md in backticks in a "Missing document" limitation/);
  f.check(report({ base: f.base, findings: [violation], rows: [rowOf(violation, 0)], limitations }));
  f.check(report({ base: f.base, findings: [violation], rows: [rowOf(violation, 0)], limitations: limitations.replace('docs/CONVENTIONS.md', 'ARCHITECTURE.md') }),
    1, /Limitations: document is in the base revision: ARCHITECTURE\.md/);
  f.check(report({ base: f.base, findings: [violation], rows: [rowOf(violation, 0)], limitations: '- Missing document: CONSTRAINTS.md is not in the base revision.' }),
    1, /Limitations: name CONSTRAINTS\.md in backticks/);

  const noAdr = fixture(t, { without: Object.keys(documents).filter(path => path.startsWith('docs/adr/')) });
  const rows = [compliant, notApplicable];
  noAdr.check(report({ base: noAdr.base, findings: [], rows }), 1, /Limitations: name docs\/adr\/ in backticks/);
  for (const name of ['docs/adr/', 'docs/adr']) {
    noAdr.check(report({ base: noAdr.base, findings: [], rows, limitations: `- Missing document: \`${name}\` has no ADR.` }));
  }
});

test('validates reports without findings and reports with incomplete evidence', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const rows = [compliant, notApplicable];
  const none = { findings: [], rows };
  f.check(report({ base: f.base, ...none }));
  f.check(report({ base: f.base, ...none, conclusion: 'FINDINGS PRESENT' }), 1, /Conclusion must be NO FINDINGS/);
  f.check(report({ base: f.base, ...none, conclusion: 'INCONCLUSIVE' }), 1, /Conclusion must be NO FINDINGS/);
  f.check(report({ base: f.base, ...none, limitations: '- Scope restriction: The request limits the review to src/.' }));
  const empty = { findings: [], rows: [] };
  f.check(report({ base: f.base, ...empty }));
  f.check(report({ base: f.base, ...empty, conclusion: 'NO FINDINGS' }), 1, /Conclusion must be INCONCLUSIVE/);

  const first = '- Unresolved requirement: ACR-001 needs the test results of the close function.';
  const second = '- Unresolved requirement: ACR-002 needs the test results of the close function.';
  f.check(report({ base: f.base, findings: [unknown] }), 1, /ACR-001: add an "Unresolved requirement" limitation that names ACR-001/);
  f.check(report({ base: f.base, findings: [unknown], limitations: first }));
  f.check(report({ base: f.base, findings: [unknown], limitations: first, conclusion: 'NO FINDINGS' }), 1, /Conclusion must be INCONCLUSIVE/);
  f.check(report({ base: f.base, findings: [violation, unknown], limitations: second }));
  f.check(report({ base: f.base, findings: [unknown], limitations: first }).replace(`- **Evidence:** ${unknown.evidence}`, `- **Evidence:** ${evidence(5)}`),
    1, /ACR-001: UNKNOWN needs a description of the missing evidence/);
});

test('validates CONFLICT results against all contradictory requirements', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const open = '- Unresolved requirement: ACR-001 needs a decision between ADR-0007 and C-0003.';
  f.check(report({ base: f.base, findings: [conflict] }), 1, /ACR-001: add an "Unresolved requirement" limitation that names ACR-001/);
  f.check(report({ base: f.base, findings: [conflict], limitations: open }));
  f.check(report({ base: f.base, findings: [{ ...conflict, reference: adrReference }], limitations: open }), 1, /ACR-001: Reference needs at least two document link\(s\)/);
  f.check(report({ base: f.base, findings: [{ ...conflict, requirement: 'ADR-0007, ADR-0003' }], limitations: open }), 1, /ACR-001: no referenced document contains the requirement ADR-0003/);
});

test('rejects structural errors', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base });
  f.check(readFileSync(join(skill, 'templates/review.md'), 'utf8'), 1, /Unfilled template placeholder: <Repository name>/);
  f.check(text.replaceAll('\n', '\r\n'), 1, /LF line endings/);
  mutations(f, text, [
    ['**Date:** 2026-11-29', '**Date:** 2026-02-30', 1, /Invalid report date/],
    ['**Date:** 2026-11-29\n', '', 1, /Metadata attributes must appear once in this order/],
    ['**Date:** 2026-11-29\n**Review scope:**', '**Review scope:** All uncommitted changes\n**Date:** 2026-11-29', 1, /Metadata attributes must appear once in this order/],
    ['**Date:** 2026-11-29\n', '**Repository:** Cache\n**Date:** 2026-11-29\n', 1, /Metadata attributes must appear once in this order/],
    ['**Date:** 2026-11-29\n', 'A note.\n**Date:** 2026-11-29\n', 1, /Metadata: unexpected text before the fields/],
    ['**Target revision:** Working tree', '**Target revision:** ', 1, /Metadata attribute Target revision is empty/],
    ['## Limitations\n\nNone recorded.\n\n', '', 1, /[Ss]ections must appear once in this order/],
    ['## Limitations', '## Restrictions', 1, /[Ss]ections must appear once in this order/],
    ['## Reviewed changes\n\nThe change', '## Reviewed changes\n\nNot recorded.', 0, /PASS/],
    ['## Reviewed changes\n\nThe change replaces the in-memory cache with an external client in `src/cache.mjs`.\n', '## Reviewed changes\n', 1, /Reviewed changes: empty section/],
    ['## Reviewed changes\n\nThe change', '## Reviewed changes\n\n### Heading\n\nThe change', 1, /Reviewed changes: unexpected finding heading/],
    ['# Architecture compliance review: Cache', '# Compliance review: Cache', 1, /First line must be/],
    ['| COMPLIANT | 1 |', '| COMPLIANT | 2 |', 1, /Summary: COMPLIANT count must be 1/],
    ['| VIOLATION | 1 |', '| VIOLATION | 2 |', 1, /Summary: VIOLATION count must be 1/],
    ['| DEVIATION | 1 |', '| DEVIATION | 0 |', 1, /Summary: DEVIATION count must be 1/],
    ['| CONFLICT | 0 |\n', '', 1, /Summary rows must appear once in this order/],
    ['| UNKNOWN | 0 |', '| UNKNOWN | -1 |', 1, /Summary count must be a non-negative integer/],
    ['| NOT APPLICABLE | 1 |', '| NOT APPLICABLE | many |', 1, /Summary count must be a non-negative integer/],
    ['| Total | 4 |', '| Total | 3 |', 1, /Summary: Total must be 4/],
    ['| Status | Count |', '| Result | Count |', 1, /Summary: invalid table columns/],
    ['| --- | --- |\n| COMPLIANT', '| - | --- |\n| COMPLIANT', 1, /Summary: invalid table separator/],
    ['None recorded.\n\n## Conclusion', '- Problem: None.\n\n## Conclusion', 1, /Limitations: use one line per limitation/],
    ['None recorded.\n\n## Conclusion', 'Missing document: `CONSTRAINTS.md`.\n\n## Conclusion', 1, /Limitations: use one line per limitation/],
    ['## Conclusion\n\nFINDINGS PRESENT', '## Conclusion\n\nFINDINGS PRESENT. The cache must be corrected.', 1, /Conclusion must be FINDINGS PRESENT/],
    ['## Conclusion\n\nFINDINGS PRESENT', '## Conclusion\n\nfindings present', 1, /Conclusion must be FINDINGS PRESENT/],
    ['| COMPLIANT | 1 |', '| COMPLIANT | <Number> |', 1, /Unfilled template placeholder: <Number>/],
    ['## Reviewed changes\n\nThe change', '## Reviewed changes\n\n<Describe the affected components, interfaces, dependencies, and source symbols.>', 1, /Unfilled template placeholder/],
  ]);
});

test('rejects invalid classifications and requirement rows', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base });
  const row = `| C-0004 | ${compliant.reference} | Keep one cache instance. | COMPLIANT | — |`;
  mutations(f, text, [
    [row, row.replace('| COMPLIANT |', '| PASSED |'), 1, /Requirement C-0004: invalid status: PASSED/],
    [row, row.replace('| COMPLIANT |', '| compliant |'), 1, /Requirement C-0004: invalid status: compliant/],
    [row, row.replace('| COMPLIANT |', '| VIOLATION |'), 1, /Requirement C-0004: Finding must be the ID of a finding/],
    [row, row.replace('| COMPLIANT | — |', '| UNKNOWN | ACR-009 |'), 1, /Requirement C-0004: Finding must be the ID of a finding/],
    [row, row.replace('| — |', '| ACR-001 |'), 1, /Requirement C-0004: Finding must be —/],
    ['| C-0004 |', '| C-0005 |', 1, /Requirement C-0005: no referenced document contains the requirement C-0005/],
    ['| C-0004 |', '| V-0009 |', 1, /Requirement V-0009: no referenced document contains the requirement V-0009/],
    [compliant.reference, '[docs/CONSTRAINTS.md](docs/CONSTRAINTS.md)', 1, /Document reference needs a document link/],
    ['| Requirement | Document reference | Requirement description | Status | Finding |', '| ID | Document | Description | Status | Finding |', 1, /Applicable requirements: invalid table columns/],
    ['| Keep one cache instance. | COMPLIANT |', '| | COMPLIANT |', 1, /Applicable requirements: incomplete table row/],
    ['| VIOLATION | ACR-001 |', '| VIOLATION | ACR-002 |', 1, /ACR-001: no requirement row refers to this finding/],
  ]);
  // One requirement result has one row and one finding. Both must agree.
  f.check(text.replace(`- **Reference:** ${adrReference}`, `- **Reference:** ${reference(adr, 'context')}`), 1, /ACR-001: the requirement row disagrees with the finding/);
  f.check(text.replace('- **Requirement:** ADR-0007', '- **Requirement:** ADR-0003'), 1, /ACR-001: no referenced document contains the requirement ADR-0003/);
  const other = { ...deviation, requirement: 'ADR-0007', reference: adrReference };
  f.check(report({ base: f.base, findings: [violation, other] }), 1, /Requirement ADR-0007: duplicate requirement row/);
});

test('rejects invalid findings', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base });
  const proof = `- **Evidence:** ${evidence(2)}`;
  mutations(f, text, [
    ['### ACR-002 — Upper case cache key', '### ACR-001 — Upper case cache key', 1, /Expected ACR-002: ACR-001/],
    ['### ACR-002 — Upper case cache key', '### ACR-003 — Upper case cache key', 1, /Expected ACR-002: ACR-003/],
    ['### ACR-001 — External cache client', '### ACR-1 — External cache client', 1, /Expected ACR-001: ACR-1/],
    ['### ACR-001 — External cache client', '### ACR-001: External cache client', 1, /Expected ACR-001: ACR-001: External/],
    ['### ACR-001 — External cache client', '#### ACR-001 — External cache client', 1, /Findings: empty section or unexpected heading/],
    ['- **Status:** VIOLATION', '- **Status:** COMPLIANT', 1, /ACR-001: invalid Status: COMPLIANT/],
    ['- **Status:** VIOLATION', '- **Status:** violation', 1, /ACR-001: invalid Status: violation/],
    [proof, '- **Evidence:** Not available.', 1, /ACR-001: VIOLATION needs a source line link in Evidence/],
    [`- **Evidence:** ${evidence(4)}`, '- **Evidence:** ', 1, /ACR-002: empty Evidence/],
    [`- **Evidence:** ${evidence(4)}`, '- **Evidence:** Not recorded.', 1, /ACR-002: DEVIATION needs a source line link in Evidence/],
    [`- **Reference:** ${adrReference}\n`, '', 1, /ACR-001: missing Reference/],
    ['- **Observation:** The change creates the cache with an external client.', '- **Observation:**', 1, /ACR-001: empty Observation/],
    ['- **Impact:** The cache leaves the process memory.\n', '', 1, /ACR-001: missing Impact/],
    ['- **Observation:** The change creates the cache with an external client.\n- **Impact:** The cache leaves the process memory.',
      '- **Impact:** The cache leaves the process memory.\n- **Observation:** The change creates the cache with an external client.', 1, /ACR-001 fields must appear in this order/],
    ['- **Recommended action:** Remove the external client or update the ADR.', '- **Recommended action:** Remove the external client or update the ADR.\n- **Owner:** Cache team', 1, /ACR-001: unexpected fields: Owner/],
    ['- **Status:** VIOLATION', 'Text before the fields.\n- **Status:** VIOLATION', 1, /ACR-001: unexpected text before the fields/],
    ['## Findings\n\n### ACR-001', '## Findings\n\nIntroduction.\n\n### ACR-001', 1, /Findings: unexpected text before the first finding/],
    [proof, `- **Evidence:** ${evidence(2).replace('#L2', '#L3')}`, 1, /Report: Invalid source link/],
    [proof, `- **Evidence:** ${evidence(2)} and [docs/ARCHITECTURE.md:1](docs/ARCHITECTURE.md#L1)`, 1, /Report: Put \?plain=1 before the line anchor of a Markdown file/],
    [proof, `- **Evidence:** ${evidence(2)} and [docs/ARCHITECTURE.md:1](docs/ARCHITECTURE.md?plain=1#L1)`, 0, /PASS/],
    [proof, '- **Evidence:** [src/cache keys.mjs:1](src/cache%20keys.mjs#L1)', 0, /PASS/],
    [proof, '- **Evidence:** [src/cache%20keys.mjs:1](src/cache%20keys.mjs#L1)', 1, /Report: Link does not match the repository path/],
  ]);
});

test('rejects invalid document and source references', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base });
  const proof = evidence(2);
  symlinkSync(join(f.repo, 'src/cache.mjs'), join(f.repo, 'src/alias.mjs'));
  // Each document case uses the link in the requirement row and in the finding.
  const links = [
    [reference(adr, 'decisions'), /Report: document has no heading "decisions"/],
    [reference(adr, 'Decision'), /Report: document has no heading "Decision"/],
    [reference('docs/adr/9999-missing.md', 'decision'), /Report: document is not a regular file in the base revision or in the target: docs\/adr\/9999-missing\.md/],
    [reference('docs/adr/0003-local-storage.md', 'decision'), /Report: document has status "Superseded by ADR-0007"/],
    [`[Decision](${adr}#decision)`, /Report: Link does not match the repository path/],
    ['[docs/adr/0007-cache.md](docs/ARCHITECTURE.md#decision)', /Report: Link does not match the repository path/],
    [`[docs/adr/0007-cache.md](/${adr}#decision)`, /Report: Invalid relative link/],
    ['[../adr/0007-cache.md](../adr/0007-cache.md#decision)', /Report: Invalid repository path/],
    [`[docs/adr/0007-cache.md](${adr}#not-a-heading)`, /Report: document has no heading "not-a-heading"/],
    ['[docs/adr/0007-cache.md](https://example.com/0007-cache.md#decision)', /ACR-001: Reference needs a document link/],
    ['[docs/adr/0007-cache.md](docs/adr/0007-cache.md)', /ACR-001: Reference needs a document link/],
  ];
  for (const [link, message] of links) {
    attempt(link, () => f.check(report({ base: f.base, findings: [{ ...violation, reference: link }, deviation] }), 1, message));
  }
  mutations(f, text, [
    [proof, '[src/cache.mjs:0](src/cache.mjs#L0)', 1, /Report: Invalid source link/],
    [proof, evidence(999), 1, /Report: source line is outside the file: src\/cache\.mjs:999/],
    [proof, evidence(2).replace('#L2', '#L3'), 1, /Report: Invalid source link/],
    [proof, '[src/cache.mjs:x](src/cache.mjs#Lx)', 1, /Report: Link does not match the repository path/],
    [proof, '[src/cache.mjs:2](docs/cache.mjs#L2)', 1, /Report: Link does not match the repository path/],
    [proof, '[src/cache.mjs:2](SRC/cache.mjs#L2)', 1, /Report: Link does not match the repository path/],
    [proof, '[SRC/cache.mjs:2](SRC/cache.mjs#L2)', 1, /Report: source is not a regular file in the target revision: SRC\/cache\.mjs/],
    [proof, '[src/missing.mjs:1](src/missing.mjs#L1)', 1, /Report: source is not a regular file in the target revision: src\/missing\.mjs/],
    [proof, '[src/alias.mjs:2](src/alias.mjs#L2)', 1, /Report: source is not a regular file in the target revision: src\/alias\.mjs/],
    [proof, '[../outside.mjs:1](../outside.mjs#L1)', 1, /Report: Invalid repository path/],
    [proof, '[/etc/hosts:1](/etc/hosts#L1)', 1, /Report: Invalid repository path/],
    [proof, '[src/cache.mjs:2](https://example.com/src/cache.mjs#L2)', 1, /Report: Invalid relative link/],
    [proof, '[src/cache.mjs:2](../src/cache.mjs#L2)', 1, /Report: Link does not match the repository path/],
  ]);
});

test('checks links in every section and ignores other links and code', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const text = report({ base: f.base });
  const changes = 'The change replaces the in-memory cache with an external client in `src/cache.mjs`.';
  f.check(text.replace(changes, 'The change replaces the cache [src/cache.mjs:99](src/cache.mjs#L99).'), 1, /Report: source line is outside the file/);
  f.check(text.replace(changes, 'See [docs/adr/0007-cache.md](docs/adr/0007-cache.md#nope).'), 1, /Report: document has no heading "nope"/);
  f.check(text.replace(changes, 'See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#not-a-heading).'), 1, /Report: document has no heading "not-a-heading"/);
  f.check(text.replace('None recorded.\n\n## Conclusion', '- Scope restriction: The review ignores [src/cache.mjs:0](src/cache.mjs#L0).\n\n## Conclusion'), 1, /Report: Invalid source link/);
  const note = [
    'The API uses YYYY-MM-DD. See [Summary](#summary), [Details](docs/ARCHITECTURE.md), and [Site](https://example.com/a).',
    '````md',
    '## Example heading',
    '[unverified:700](../missing#L700)',
    '[docs/adr/0007-cache.md](docs/adr/0007-cache.md#missing)',
    '```',
    '````',
    '<!--',
    '### ACR-999 — Hidden finding',
    '[hidden:1](src/missing.mjs#L1)',
    '-->',
    '`[src/cache.mjs:99](src/cache.mjs#L99)` is literal code.',
  ].join('\n');
  f.check(text.replace(changes, note));
});

test('resolves duplicate headings and rejects a symbolic link in a commit', t => {
  const f = fixture(t);
  f.write('src/cache.mjs', changed);
  const rows = [{ ...notApplicable, requirement: 'Interfaces', reference: reference('docs/ARCHITECTURE.md', 'interfaces-1'), description: 'The worker has one queue.' }];
  f.check(report({ base: f.base, findings: [], rows }));
  f.check(report({ base: f.base, findings: [], rows: [{ ...rows[0], reference: reference('docs/ARCHITECTURE.md', 'interfaces-2') }] }), 1, /Report: document has no heading "interfaces-2"/);
  symlinkSync(join(f.repo, 'src/cache.mjs'), join(f.repo, 'src/alias.mjs'));
  const head = f.commit();
  const findings = [{ ...violation, evidence: '[src/alias.mjs:2](src/alias.mjs#L2)' }];
  f.check(report({ base: f.base, target: head, scope: 'Commit', findings }), 1, /Report: source is not a regular file in the target revision: src\/alias\.mjs/);
});
