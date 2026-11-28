import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const skill = fileURLToPath(new URL('../', import.meta.url));
const constraints = 'handbook/CONSTRAINTS.md';
const conventions = 'handbook/CONVENTIONS.md';
const link = n => `[src/cache keys.js:${n}](../src/cache%20keys.js#L${n})`;
const emptyVersions = '## Technology versions\n\nNone recorded.';

function document(path, level = 'full') {
  const constraint = path === constraints;
  const brief = level === 'brief';
  const type = constraint ? 'Constraint' : 'Convention';
  const id = constraint ? 'C-0042' : 'V-0017';
  const category = constraint ? 'State' : 'Naming';
  const title = constraint ? 'Cache availability' : 'Lookup keys';
  const gap = constraint ? 'C-0099' : 'V-0099';
  const proof = brief ? '' : constraint
    ? `- **Change implications:** Reads fail before initialization.\n- **Evidence:** ${link(1)}\n- **Verification:** Inspect the guard.`
    : `- **Usage:** Name lookup keys consistently.\n\n| Example from an independent implementation | Evidence |\n| --- | --- |\n| \`firstKey\` | ${link(2)} |\n| \`otherKey\` | ${link(3)} |`;
  const related = brief ? '' : `- **Related:** ${constraint ? 'V-0017' : 'C-0042'}\n`;
  const rationale = level === 'full' ? '- **Rationale:** Not recorded.\n' : '';
  const question = brief ? '' : '- **Open question:** Inspect other callers.\n';
  const gaps = brief
    ? '| ID | Uninspected area or conflicting rule IDs | Missing evidence |\n| --- | --- | --- |\n| GAP-001 | CLI | Startup order |'
    : '| ID | Uninspected area or conflicting rule IDs | Missing evidence | Next action |\n| --- | --- | --- | --- |\n| GAP-001 | CLI | Startup order | Inspect callers. |';
  return `# ${basename(path, '.md')}: Cache

**Date:** 2024-02-29
**Record Type:** Retrospective
**Evidence:** Source code.

## Scope

The JavaScript cache in src/.

${constraint ? `${emptyVersions}\n\n` : ''}## ${type} index

| ID | Title | Category | Scope | Superseded by |
| --- | --- | --- | --- | --- |
| ${id} | ${title} | ${category} | src/ | — |
| ${gap} | One use | Other | src/ | — |

## ${type}s

### ${id} — ${title}

- **Category:** ${category}
- **Scope:** src/
- **Requirement:** ${constraint ? 'MUST' : 'SHOULD'}
- **Rule:** ${title} in the cache.
${proof}
- **Exceptions:** None found in the inspected scope.
${related}${rationale}
## Observations

### ${gap} — One use

- **Category:** Other
- **Scope:** src/
- **Observation:** One cache guard.
- **Evidence:** ${link(1)}
${question}
## Known gaps and open questions

${gaps}
`;
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), `${basename(skill)}-`));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const repo = join(dir, 'target repo');
  const installed = join(dir, 'installed skill');
  for (const name of ['scripts', 'templates']) cpSync(join(skill, name), join(installed, name), { recursive: true });
  const write = (path, content) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), content);
  };
  write('src/cache keys.js', 'if (!cache) throw Error();\nconst firstKey = 1;\nconst otherKey = 2;\n');
  write(constraints, document(constraints));
  write(conventions, document(conventions));
  const run = (...args) => spawnSync(process.execPath, [join(installed, 'scripts/validate-codebase-rules.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  const validate = (...paths) => run(...paths, '--repo', repo);
  return { repo, dir, write, run, validate };
}

function expect(result, code, pattern) {
  assert.ifError(result.error);
  assert.equal(result.status, code, result.stdout + result.stderr);
  assert.match(result.stdout + result.stderr, pattern);
}

test('an installed validator checks each file and the pair at custom paths', t => {
  const f = fixture(t);
  expect(f.validate(constraints), 0, /PASS/);
  expect(f.validate(conventions), 0, /PASS/);
  expect(f.validate(conventions, constraints), 0, /PASS/);
  expect(f.run('--help'), 0, /Usage: node validate-codebase-rules\.mjs/);
  expect(f.run('--unknown'), 2, /option/i);
});

test('validates brief and standard documents with the matching --detail level', t => {
  const f = fixture(t);
  expect(f.validate(constraints, conventions, '--detail', 'full'), 0, /PASS/);
  f.write(constraints, document(constraints, 'brief'));
  f.write(conventions, document(conventions, 'brief'));
  expect(f.validate(constraints, conventions, '--detail', 'brief'), 0, /PASS/);
  expect(f.validate(constraints, conventions), 1, /missing|fields/i);
  f.write(constraints, document(constraints, 'standard'));
  f.write(conventions, document(conventions, 'standard'));
  expect(f.validate(constraints, conventions, '--detail', 'standard'), 0, /PASS/);
  expect(f.validate(constraints, conventions), 1, /missing|fields/i);
  f.write(constraints, document(constraints));
  expect(f.validate(constraints, '--detail', 'brief'), 1, /unexpected fields/);
});

test('rejects an unknown --detail value', t => {
  const f = fixture(t);
  expect(f.validate(constraints, '--detail', 'verbose'), 2, /--detail must be brief, standard, or full/);
  expect(f.validate(constraints, '--detail', 'Brief'), 2, /--detail must be brief, standard, or full/);
  expect(f.run('--detail'), 2, /detail/i);
});

test('brief documents reject sub-items and columns outside the level', t => {
  const f = fixture(t);
  const original = document(constraints, 'brief');
  const gaps = '| ID | Uninspected area or conflicting rule IDs | Missing evidence |\n| --- | --- | --- |\n| GAP-001 | CLI | Startup order |';
  const fullGaps = '| ID | Uninspected area or conflicting rule IDs | Missing evidence | Next action |\n| --- | --- | --- | --- |\n| GAP-001 | CLI | Startup order | Inspect callers. |';
  for (const [before, after, message] of [
    ['- **Rule:** Cache availability in the cache.', `- **Rule:** Cache availability in the cache.\n- **Evidence:** ${link(1)}`, /unexpected fields: Evidence/],
    ['- **Category:** State\n', '', /missing Category/],
    [`- **Evidence:** ${link(1)}`, `- **Evidence:** ${link(1)}\n- **Open question:** Inspect other callers.`, /unexpected fields: Open question/],
    [gaps, fullGaps, /Known gaps.*columns/i],
  ]) {
    assert.ok(original.includes(before), before);
    f.write(constraints, original.replace(before, after));
    expect(f.validate(constraints, '--detail', 'brief'), 1, message);
  }
  const examples = `\n| Example from an independent implementation | Evidence |\n| --- | --- |\n| \`firstKey\` | ${link(2)} |\n| \`otherKey\` | ${link(3)} |`;
  f.write(conventions, document(conventions, 'brief').replace('- **Rule:** Lookup keys in the cache.', `- **Rule:** Lookup keys in the cache.${examples}`));
  expect(f.validate(conventions, '--detail', 'brief'), 1, /unexpected fields: Examples/);
  f.write(conventions, document(conventions));
  expect(f.validate(conventions, '--detail', 'brief'), 1, /unexpected fields: Usage/);
});

test('standard documents keep their fields and treat Related as optional', t => {
  const f = fixture(t);
  const original = document(constraints, 'standard');
  f.write(constraints, original.replace('- **Related:** V-0017\n', ''));
  expect(f.validate(constraints, '--detail', 'standard'), 0, /PASS/);
  f.write(constraints, original.replace('- **Related:** V-0017', '- **Related:** Not applicable.'));
  expect(f.validate(constraints, '--detail', 'standard'), 1, /omit Related/);
  f.write(constraints, original.replace(`- **Evidence:** ${link(1)}\n`, ''));
  expect(f.validate(constraints, '--detail', 'standard'), 1, /missing Evidence/);
  f.write(constraints, document(constraints, 'brief'));
  expect(f.validate(constraints, '--detail', 'standard'), 1, /missing/);
});

test('requires Technology versions after Scope only in constraints', t => {
  const f = fixture(t);
  const legacy = document(constraints).replace(`${emptyVersions}\n\n`, '');
  for (const text of [legacy, `${legacy}\n${emptyVersions}\n`]) {
    f.write(constraints, text);
    expect(f.validate(constraints), 1, /sections.*Technology versions/i);
  }
  f.write(conventions, document(conventions).replace('## Convention index', `${emptyVersions}\n\n## Convention index`));
  expect(f.validate(conventions), 1, /sections/i);
});

test('validates separate Java build, target, and runtime versions and their evidence', t => {
  const f = fixture(t);
  f.write('build.gradle', "plugins { id 'java' }\njava.toolchain.languageVersion = JavaLanguageVersion.of(21)\ntasks.withType(JavaCompile).configureEach { options.release = 17 }\n");
  f.write('Dockerfile', 'FROM eclipse-temurin:17-jre\n');
  const runtimeLink = '[Dockerfile:1](../Dockerfile#L1)';
  const versions = `## Technology versions

| Component | Version | Scope | Evidence |
| --- | --- | --- | --- |
| JDK | 21 | Service build toolchain | [build.gradle:2](../build.gradle#L2) |
| Java | 17 | Service compilation target | [build.gradle:3](../build.gradle#L3) |
| Java runtime | 17 | Service runtime image | ${runtimeLink} |`;
  const text = document(constraints).replace(emptyVersions, versions);
  f.write(constraints, text);
  expect(f.validate(constraints, conventions), 0, /PASS/);

  for (const [before, after, message] of [
    ['| Component |', '| Technology |', /Technology versions.*columns/i],
    [runtimeLink, '[Dockerfile](../Dockerfile)', /Technology versions.*source line link/i],
    [runtimeLink, '[Dockerfile:2](../Dockerfile#L2)', /source line outside file/i],
  ]) {
    f.write(constraints, text.replace(before, after));
    expect(f.validate(constraints), 1, message);
  }
});

test('empty template sections and retained template comments are valid', t => {
  const f = fixture(t);
  const emptyHeadings = ['## Constraint index', '## Constraints', '## Observations', '## Known gaps and open questions'];
  const text = document(constraints).split(/(?=^## )/m).map(section => {
    const [heading] = section.split('\n', 1);
    return emptyHeadings.includes(heading) ? `${heading}\n\nNone recorded.\n\n` : section;
  }).join('').replace('## Scope', '<!-- Copy C-NNNN. -->\n## Scope');
  f.write(constraints, text);
  expect(f.validate(constraints), 0, /PASS/);
});

test('accepts ordinary Markdown links and literal code examples', t => {
  const f = fixture(t);
  const note = [
    'The API uses YYYY-MM-DD. See [Lifecycle](#Lifecycle).',
    '````md',
    '## Example heading',
    '[unverified:700](../missing#L700)',
    '```',
    '````',
    '<!--',
    '### C-9999 — Hidden heading',
    '-->',
  ].join('\n');
  const text = document(constraints)
    .replace('The JavaScript cache in src/.', note)
    .replace('| C-0042 | Cache availability |', '| [C-0042](#c-0042--cache-availability) | Cache availability |');
  f.write(constraints, text);
  expect(f.validate(constraints), 0, /PASS/);
});

test('invalid changes fail against the corresponding template', t => {
  const f = fixture(t);
  const cases = [
    [constraints, '2024-02-29', '2023-02-29', /date/i],
    [constraints, '## Observations', '## Unknown heading', /section/i],
    [constraints, '**Date:** 2024-02-29\n**Record Type:** Retrospective', '**Record Type:** Retrospective\n**Date:** 2024-02-29', /metadata/i],
    [constraints, '**Evidence:** Source code.', '**Evidence:** Source code.\n**Schema version:** 1.0', /metadata/i],
    [constraints, '### C-0042', '### V-0042', /ID|C-NNNN/i],
    [constraints, '### C-0099', '### C-0042', /duplicate/i],
    [constraints, '| State | src/ | — |', '| Other | src/ | — |', /index/i],
    [constraints, '| C-0042 | Cache availability', '| C-0043 | Cache availability', /index/i],
    [constraints, 'Requirement:** MUST', 'Requirement:** SHOULD', /requirement/i],
    [constraints, '- **Category:** Other', '- **Requirement:** MUST\n- **Category:** Other', /field|observation/i],
    [constraints, 'Category:** State', 'Category:** Unlisted', /category/i],
    [constraints, 'Related:** V-0017', 'Related:** V-17', /V-17/],
    [constraints, 'One cache guard.', '<Describe the behavior seen in the source.>', /placeholder/i],
    [constraints, '| GAP-001 | CLI', '| GAP-1 | CLI', /gap ID/i],
    [constraints, '- **Evidence:** ' + link(1), '- **Evidence:** Not recorded.', /evidence/i],
    [conventions, link(3), link(3).replace('#L3', '#L2'), /link|line/i],
    [conventions, link(3), link(9), /line/i],
    [conventions, link(3), link(3).replace('../src/', '../elsewhere/'), /link|path/i],
    [conventions, link(3), link(3).replaceAll('src/', 'SRC/'), /source path/i],
    [conventions, link(3), '[../outside.js:1](../../outside.js#L1)', /path/i],
    [conventions, `| \`otherKey\` | ${link(3)} |`, `| \`firstKey\` | ${link(2)} |`, /example/i],
    [conventions, '| Example from an independent implementation | Evidence |', '| Name | File |', /table|example/i],
  ];
  for (const [path, before, after, message] of cases) {
    const original = document(path);
    assert.ok(original.includes(before), before);
    f.write(path, original.replace(before, after));
    expect(f.validate(path), 1, message);
  }
});

test('rejects the legacy Technical review section in either document', t => {
  const f = fixture(t);
  for (const path of [constraints, conventions]) {
    f.write(path, document(path) + '\n## Technical review\n\n**Maintainers:** Cache team\n**Last reviewed:** Pending review.\n');
    expect(f.validate(path), 1, /sections/i);
  }
});

test('rejects legacy fields and table columns in either document', t => {
  const f = fixture(t);
  const cases = [
    ['**Date:**', '**Status:** Draft\n**Date:**', /metadata/i],
    ['- **Rule:**', '- **Status:** Pending review\n- **Rule:**', /fields/i],
    ['- **Rationale:** Not recorded.', '- **Rationale:** Not recorded.\n- **Owner:** Cache team', /fields/i],
    ['- **Rationale:** Not recorded.', '- **Rationale:** Not recorded.\n- **History:** Added in the first release.', /fields/i],
    ['- **Category:** Other', '- **Status:** OBSERVED\n- **Category:** Other', /fields/i],
    ['| Scope | Superseded by |', '| Scope | Status | Superseded by |', /index.*columns/i],
    ['| Missing evidence | Next action |', '| Missing evidence | Owner | Next action |', /known gaps.*columns/i],
  ];
  for (const path of [constraints, conventions]) {
    const original = document(path);
    for (const [before, after, message] of cases) {
      assert.ok(original.includes(before), before);
      f.write(path, original.replace(before, after));
      expect(f.validate(path), 1, message);
    }
  }
});

test('checks related IDs in the supplied documents and superseded entries', t => {
  const f = fixture(t);
  f.write(constraints, document(constraints).replace('Related:** V-0017', 'Related:** C-9999'));
  expect(f.validate(constraints), 1, /C-9999/);
  f.write(constraints, document(constraints).replace('Related:** V-0017', 'Related:** V-9999'));
  expect(f.validate(constraints), 0, /PASS/);
  expect(f.validate(constraints, conventions), 1, /V-9999/);
  f.write(constraints, document(constraints).replace('| State | src/ | — |', '| State | src/ | C-9999 |'));
  expect(f.validate(constraints), 1, /C-9999/);
});

test('rejects the unfilled templates and references through a symbolic link', t => {
  const f = fixture(t);
  for (const [path, template] of [[constraints, 'cons.md'], [conventions, 'conv.md']]) {
    f.write(path, readFileSync(join(skill, 'templates', template), 'utf8'));
    expect(f.validate(path), 1, /placeholder/i);
  }
  symlinkSync(join(f.repo, 'src/cache keys.js'), join(f.repo, 'src/alias.js'));
  f.write(conventions, document(conventions).replace(link(3), '[src/alias.js:3](../src/alias.js#L3)'));
  expect(f.validate(conventions), 1, /source|symbolic link/i);
});
