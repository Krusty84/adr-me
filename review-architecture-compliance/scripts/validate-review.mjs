#!/usr/bin/env node
/*
 * SPDX-FileCopyrightText: Copyright (c) 2026 Alexey Sedoykin
 * SPDX-License-Identifier: MIT
 */

// Structural and reference checks for an architecture compliance review. A pass does not show compliance.

import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const usage = "Usage: node validate-review.mjs <report.md> [--repo <root>]";
const emptySection = "None recorded.";
const statuses = ["COMPLIANT", "VIOLATION", "DEVIATION", "CONFLICT", "UNKNOWN", "NOT APPLICABLE"];
const findingStatuses = statuses.slice(1, 5);
const treeScopes = { "Unstaged changes": "Working tree", "Staged changes": "Index", "All uncommitted changes": "Working tree" };
const scopes = [...Object.keys(treeScopes), "Commit", "Commit range", "Branch changes"];
const treeTargets = [...new Set(Object.values(treeScopes))];
const standardDocuments = ["ARCHITECTURE.md", "CONSTRAINTS.md", "CONVENTIONS.md", "docs/adr/"];
const sha = "[0-9a-f]{40}|[0-9a-f]{64}";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function visibleText(text) {
  let fence = "";
  let comment = false;
  return text.split("\n").map(line => {
    if (comment) {
      const end = line.indexOf("-->");
      if (end < 0) return "";
      comment = false;
      line = line.slice(end + 3);
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
      return "";
    }
    if (marker && !(marker[1][0] === "`" && marker[2].includes("`"))) {
      fence = marker[1];
      return "";
    }
    return line.replace(/(`+)(?!`).*?\1(?!`)|<!--.*?(-->|$)/g, (match, ticks, end) => {
      if (ticks) return match;
      comment = !end;
      return "";
    });
  }).join("\n");
}

// Keep the template order. A Map alone would hide duplicate headings or fields.
function blocks(text, delimiter, where) {
  const [intro, ...parts] = text.split(delimiter);
  const items = new Map();
  for (let i = 0; i < parts.length; i += 2) {
    const name = parts[i].trim();
    check(!items.has(name), `${where}: duplicate ${name}`);
    items.set(name, parts[i + 1].trim());
  }
  return { intro: intro.trim(), items };
}

function sameOrder(actual, expected, what) {
  check([...actual.keys()].join("\n") === [...expected.keys()].join("\n"),
    `${what} must appear once in this order: ${[...expected.keys()].join(", ")}`);
}

// Metadata attributes start with "**Name:**". Finding fields start with "- **Name:**".
function fields(text, where, record = false) {
  const { intro, items } = blocks(text, record ? /^- \*\*([^*\n]+):\*\*[ \t]*/gm : /^\*\*([^*\n]+):\*\*[ \t]*/gm, where);
  check(!intro, `${where}: unexpected text before the fields`);
  return items;
}

function checkFields(actual, model, where) {
  const keys = [...actual.keys()];
  const extra = keys.filter(key => !model.has(key));
  check(!extra.length, `${where}: unexpected fields: ${extra.join(", ")}`);
  const present = [...model.keys()].filter(key => keys.includes(key));
  check(keys.join("\n") === present.join("\n"), `${where} fields must appear in this order: ${[...model.keys()].join(", ")}`);
  for (const [key, sample] of model) {
    check(keys.includes(key), `${where}: missing ${key}`);
    const value = actual.get(key);
    check(value, `${where}: empty ${key}`);
    if (/^<[^<>\n]+\s\|\s[^<>\n]+>$/.test(sample)) check(sample.slice(1, -1).split(" | ").includes(value), `${where}: invalid ${key}: ${value}`);
  }
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value + "T");
}

function cells(line) {
  const row = line.trim();
  if (!row.startsWith("|") || !row.endsWith("|")) return [];
  return row.slice(1, -1).split(/(?<!\\)\|/).map(cell => cell.replaceAll("\\|", "|").trim());
}

function table(text, model, where) {
  const [heading, separator = "", ...rows] = text.split("\n");
  const expected = cells(model.split("\n")[0]);
  check(cells(heading).join("\n") === expected.join("\n"), `${where}: invalid table columns`);
  const alignment = cells(separator);
  check(alignment.length === expected.length && alignment.every(cell => /^:?-{3,}:?$/.test(cell)),
    `${where}: invalid table separator`);
  check(rows.length, `${where}: empty table`);
  return rows.map(row => {
    const values = cells(row);
    check(values.length === expected.length && values.every(Boolean), `${where}: incomplete table row: ${row}`);
    return values;
  });
}

function links(text) {
  const found = [];
  const prose = text.replace(/(`+)(?!`)[^\n]*?\1(?!`)/g, "");
  const start = /(?<![!\\])\[((?:[^\[\]\n]|\[[^\]\n]*\])*)\]\(/g;
  for (const match of prose.matchAll(start)) {
    const offset = match.index + match[0].length;
    let depth = 1;
    let end = offset;
    while (end < prose.length && prose[end] !== "\n" && depth) {
      if (prose[end] === "(") depth++;
      if (prose[end] === ")") depth--;
      end++;
    }
    const target = prose.slice(offset, depth ? end : end - 1);
    if (/:\s*[-+]?\d/.test(match[1]) || /#L\d/.test(target)) found.push({ label: match[1], target, kind: "source" });
    else if (/^[^\s#]+#/.test(target) && !/^[a-z][\w+.-]*:/i.test(target)) found.push({ label: match[1], target, kind: "document" });
  }
  return found;
}

// The form of one repository link. Return its repository path and its line or heading anchor.
function reference({ label, target }, source, ctx) {
  const caption = source ? label.match(/^(.+):([1-9]\d*)$/) : null;
  const match = target.match(source ? /^([^\s<>\\?#]+)(\?plain=1)?#L([1-9]\d*)$/ : /^([^\s<>\\?#]+)#([^\s<>\\#]+)$/);
  check(source ? caption && match && caption[2] === match[3] : match, `Invalid ${source ? "source" : "document"} link: [${label}](${target})`);
  const path = source ? caption[1] : label;
  check(!/^[a-z][\w+.-]*:|[\\\x00-\x1f]/i.test(path) && path.split("/").every(part => part && part !== "." && part !== ".."),
    `Invalid repository path: ${path}`);
  if (source) check((match[2] ?? "") === (/\.md$/i.test(path) ? "?plain=1" : ""),
    `Put ?plain=1 before the line anchor of a Markdown file: [${label}](${target})`);
  let segments;
  let anchor;
  try {
    segments = match[1].split("/").map(decodeURIComponent);
    anchor = source ? null : decodeURIComponent(match[2]);
  } catch {
    throw new Error(`Invalid encoding in link: ${target}`);
  }
  check(!/^[a-z][\w+.-]*:/i.test(match[1]) && segments.every(part => part && !/[/\\\x00-\x1f]/.test(part)), `Invalid relative link: ${target}`);
  // The target starts at the report file. It must lead to the stated repository path.
  check(relative(ctx.root, resolve(ctx.location, ...segments)) === path, `Link does not match the repository path: [${label}](${target})`);
  return source ? { path, line: Number(caption[2]) } : { path, anchor };
}

function git(root, ...args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 1024 ** 3, timeout: 30000 });
  check(!result.error && result.status === 0, `Git command failed: git ${args[0]}: ${result.error?.message || result.stderr.trim()}`);
  return result.stdout;
}

// A revision of the review: "Working tree", "Index", or a commit SHA. `files` maps a path to its mode and blob.
function revision(root, value) {
  const commit = !treeTargets.includes(value);
  const name = commit ? value.toLowerCase() : value;
  if (commit) check(isCommit(root, name), `Revision is not a commit in the repository: ${value}`);
  if (name === "Working tree") return { name, commit, files: null };
  // Index entries are "mode object stage"; tree entries are "mode type object".
  const pattern = name === "Index" ? /^(\d+) ([0-9a-f]+) \d+\t([\s\S]+)$/ : /^(\d+) \w+ ([0-9a-f]+)\t([\s\S]+)$/;
  const entries = name === "Index" ? git(root, "ls-files", "-s", "-z") : git(root, "ls-tree", "-r", "-z", name);
  const files = new Map(entries.split("\0").filter(Boolean).map(entry => {
    const [, mode, object, path] = entry.match(pattern);
    return [path, { mode, object }];
  }));
  return { name, commit, files };
}

function reader(root) {
  const cache = new Map();
  // The content of a regular file at a revision. Null when the file is absent or is not a regular file.
  return (rev, path) => {
    const key = `${rev.name}\n${path}`;
    if (cache.has(key)) return cache.get(key);
    let content = null;
    if (!rev.files) {
      let target = root;
      let found = true;
      for (const part of path.split("/")) {
        if (!lstatSync(target, { throwIfNoEntry: false })?.isDirectory() || !readdirSync(target).includes(part)) {
          found = false;
          break;
        }
        target = join(target, part);
      }
      if (found && lstatSync(target, { throwIfNoEntry: false })?.isFile()) content = readFileSync(target, "utf8");
    } else {
      const entry = rev.files.get(path);
      if (entry && ["100644", "100755"].includes(entry.mode)) content = git(root, "cat-file", "blob", entry.object);
    }
    cache.set(key, content);
    return content;
  };
}

function isCommit(root, name) {
  const result = spawnSync("git", ["cat-file", "-t", name], { cwd: root, encoding: "utf8", timeout: 30000 });
  return !result.error && result.status === 0 && result.stdout.trim() === "commit";
}

function isAncestor(root, a, b) {
  return spawnSync("git", ["merge-base", "--is-ancestor", a, b], { cwd: root, timeout: 30000 }).status === 0;
}

// Heading anchors in the GitHub format: lower case, without punctuation, each space changed to a hyphen.
function anchors(text) {
  const used = new Map();
  const found = new Set();
  for (const [, heading] of visibleText(text).matchAll(/^ {0,3}#{1,6} +(.*?)[ \t]*#*[ \t]*$/gm)) {
    const slug = heading.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").trim().replace(/ /g, "-");
    const count = used.get(slug) ?? 0;
    used.set(slug, count + 1);
    found.add(count ? `${slug}-${count}` : slug);
  }
  return found;
}

function documentLink(link, ctx) {
  const { path, anchor } = reference(link, false, ctx);
  const key = `document\n${path}#${anchor}`;
  if (!ctx.checked.has(key)) {
    const before = ctx.read(ctx.base, path);
    const after = ctx.read(ctx.target, path);
    const content = before ?? after;
    check(content !== null, `document is not a regular file in the base revision or in the target: ${path}`);
    const status = content.match(/^\*\*Status:\*\* ((?:Superseded|Rejected|Deprecated)\b.*)$/im);
    check(!status, `document has status "${status?.[1]}". Do not use it as an active requirement: ${path}`);
    check(anchors(content).has(anchor), `document has no heading "${anchor}": ${path}`);
    ctx.checked.set(key, { path, content });
    // The base revision is the compliance baseline. A different target text cannot replace it.
    if (before !== after) ctx.changed.add(path);
  }
  return ctx.checked.get(key);
}

function sourceLink(link, ctx) {
  const { path, line } = reference(link, true, ctx);
  const key = `source\n${path}:${line}`;
  if (ctx.checked.has(key)) return;
  const content = ctx.read(ctx.target, path);
  check(content !== null, `source is not a regular file in the target revision: ${path}`);
  const lines = content.split(/\r\n|[\r\n]/);
  if (lines.at(-1) === "") lines.pop();
  check(line <= lines.length, `source line is outside the file: ${path}:${line}`);
  ctx.checked.set(key, true);
}

// Check each repository link in a text. Return the document links and the source links.
function checkLinks(text, ctx) {
  const documents = [];
  const sources = [];
  for (const link of links(text)) {
    if (link.kind === "document") documents.push(documentLink(link, ctx));
    else sources.push(sourceLink(link, ctx));
  }
  return { documents, sources };
}

// Each identifier must be in one referenced document. Each document must contain one identifier.
function checkRequirement(text, documents, where) {
  const ids = text.split(", ");
  check(ids.every(id => id.trim()), `${where}: invalid requirement identifier: ${text}`);
  for (const id of ids) check(documents.some(({ content }) => content.includes(id)), `${where}: no referenced document contains the requirement ${id}`);
  for (const { path, content } of documents) check(ids.some(id => content.includes(id)), `${where}: ${path} does not contain the requirement ${text}`);
}

const plain = text => text.replace(/(`+)(?!`)[^\n]*?\1(?!`)/g, "").replace(/\[[^\]\n]*\]\([^)\n]*\)/g, "").trim();

function finding(id, body, model, ctx) {
  const values = fields(body, id, true);
  checkFields(values, model, id);
  const status = values.get("Status");
  const reference = checkLinks(values.get("Reference"), ctx).documents;
  const evidence = checkLinks(values.get("Evidence"), ctx).sources;
  check(reference.length >= (status === "CONFLICT" ? 2 : 1), `${id}: Reference needs ${status === "CONFLICT" ? "at least two" : "a"} document link(s)`);
  check(!["VIOLATION", "DEVIATION"].includes(status) || evidence.length, `${id}: ${status} needs a source line link in Evidence`);
  if (status === "UNKNOWN") check(plain(values.get("Evidence")), `${id}: UNKNOWN needs a description of the missing evidence in Evidence`);
  checkRequirement(values.get("Requirement"), reference, id);
  return { status, requirement: values.get("Requirement"), reference: values.get("Reference") };
}

function validate(file, root) {
  check(lstatSync(file, { throwIfNoEntry: false })?.isFile(), `Report does not exist or is not a regular file: ${file}`);
  file = realpathSync(file);
  const path = relative(root, file);
  // A report outside the repository has no file location. Its links start at the repository root.
  const location = path !== ".." && !path.startsWith("../") && !isAbsolute(path) ? dirname(file) : root;
  const raw = readFileSync(file, "utf8");
  check(!raw.includes("\r"), "Use LF line endings");
  const text = visibleText(raw);
  const template = visibleText(readFileSync(new URL("../templates/review.md", import.meta.url), "utf8"));
  const unfilled = template.match(/<[^<>\n]+>/g).find(value => text.includes(value));
  check(!unfilled, `Unfilled template placeholder: ${unfilled}`);
  check(/^# Architecture compliance review: \S[^\n]*\n/.test(text), "First line must be # Architecture compliance review: <Repository name>");
  const split = input => blocks(input.slice(input.indexOf("\n") + 1), /^## (.+)$/gm, "Sections");
  const doc = split(text);
  const model = split(template);
  sameOrder(doc.items, model.items, "Sections");
  for (const [name, body] of doc.items) {
    check(body && !/^#{1,2} |^#{4,6} /m.test(body), `${name}: empty section or unexpected heading`);
    if (name !== "Findings") check(!/^### /m.test(body), `${name}: unexpected finding heading`);
  }

  const metadata = fields(doc.intro, "Metadata");
  const names = [...fields(model.intro, "Template").keys()];
  check([...metadata.keys()].join("\n") === names.join("\n"), `Metadata attributes must appear once in this order: ${names.join(", ")}`);
  for (const [name, value] of metadata) check(value, `Metadata attribute ${name} is empty`);
  const [date, scope, baseValue, targetValue] = names.map(name => metadata.get(name));
  check(validDate(date), "Invalid report date");
  check(scopes.includes(scope), `Invalid Review scope: ${scope}`);
  const commit = new RegExp(`^(?:${sha})$`, "i");
  check(commit.test(baseValue), `Base revision must be a full commit SHA: ${baseValue}`);
  check(commit.test(targetValue) || treeTargets.includes(targetValue), `Target revision must be a full commit SHA, Index, or Working tree: ${targetValue}`);

  const base = revision(root, baseValue);
  const target = revision(root, targetValue);
  const tree = treeScopes[scope];
  if (tree) {
    check(targetValue === tree, `Review scope "${scope}" requires Target revision ${tree}`);
    check(base.name === git(root, "rev-parse", "HEAD").trim(), `Review scope "${scope}" requires Base revision HEAD`);
  } else {
    check(target.commit, `Review scope "${scope}" requires Target revision to be a full commit SHA`);
    const parents = git(root, "rev-parse", `${target.name}^@`).trim().split("\n").filter(Boolean);
    if (scope === "Commit") check(parents.includes(base.name), `Review scope "Commit" requires Base revision to be a parent of the target commit`);
    else check(base.name !== target.name && isAncestor(root, base.name, target.name),
      `Review scope "${scope}" requires Base revision to be an ancestor of the target commit`);
  }

  const ctx = { root, location, base, target, read: reader(root), checked: new Map(), changed: new Set() };
  // Each link in the report is checked here once. Later calls only count the links of a field.
  try {
    checkLinks(text, ctx);
  } catch (error) {
    throw new Error(`Report: ${error.message}`);
  }

  const summary = table(doc.items.get("Summary"), model.items.get("Summary"), "Summary");
  const labels = [...statuses, "Total"];
  check(summary.length === labels.length && labels.every((label, i) => summary[i][0] === label),
    `Summary rows must appear once in this order: ${labels.join(", ")}`);
  for (const [, count] of summary) check(/^\d+$/.test(count), `Summary count must be a non-negative integer: ${count}`);

  const findingBody = doc.items.get("Findings");
  const sample = blocks(model.items.get("Findings"), /^### (.+)$/gm, "Template").items.values().next().value;
  const findingModel = fields(sample, "Template", true);
  const findings = new Map();
  if (findingBody !== emptySection) {
    const { intro, items } = blocks(findingBody, /^### (.+)$/gm, "Findings");
    check(!intro, "Findings: unexpected text before the first finding");
    let number = 0;
    for (const [heading, body] of items) {
      const id = `ACR-${String(++number).padStart(3, "0")}`;
      check(heading.startsWith(`${id} — `), `Finding headings must use sequential unique IDs. Expected ${id}: ${heading}`);
      findings.set(id, finding(id, body, findingModel, ctx));
    }
  }

  const requirementBody = doc.items.get("Applicable requirements");
  const requirementModel = model.items.get("Applicable requirements");
  const columns = cells(requirementModel.split("\n")[0]);
  const rows = requirementBody === emptySection ? [] : table(requirementBody, requirementModel, "Applicable requirements")
    .map(values => Object.fromEntries(columns.map((column, i) => [column, values[i]])));
  const seen = new Set();
  for (const row of rows) {
    const { Requirement: requirement, "Document reference": reference, Status: status, Finding: listed } = row;
    const where = `Requirement ${requirement}`;
    check(statuses.includes(status), `${where}: invalid status: ${status}`);
    check(!seen.has(requirement), `${where}: duplicate requirement row`);
    seen.add(requirement);
    const documents = checkLinks(reference, ctx).documents;
    check(documents.length, `${where}: Document reference needs a document link`);
    checkRequirement(requirement, documents, where);
    check(findingStatuses.includes(status) ? findings.has(listed) : listed === "—",
      `${where}: Finding must be ${findingStatuses.includes(status) ? "the ID of a finding" : "—"}`);
  }
  for (const [id, result] of findings) {
    const row = rows.find(({ Finding }) => Finding === id);
    check(row, `${id}: no requirement row refers to this finding`);
    check(row.Status === result.status && row.Requirement === result.requirement && row["Document reference"] === result.reference,
      `${id}: the requirement row disagrees with the finding`);
  }
  for (const [status, count] of summary.slice(0, -1)) {
    const expected = rows.filter(({ Status }) => Status === status).length;
    check(count === String(expected), `Summary: ${status} count must be ${expected}`);
  }
  check(summary.at(-1)[1] === String(rows.length), `Summary: Total must be ${rows.length}`);

  const limitationBody = doc.items.get("Limitations");
  const limitationTypes = model.items.get("Limitations").match(/^- <([^<>\n]+)>: /m)[1].split(" | ");
  const lines = limitationBody === emptySection ? [] : limitationBody.split("\n");
  const form = new RegExp(`^- (${limitationTypes.join("|")}): \\S.*$`);
  for (const line of lines) check(form.test(line), `Limitations: use one line per limitation in the form "- <Type>: <Description>": ${line}`);
  const described = type => lines.filter(line => line.startsWith(`- ${type}: `)).map(line => line.slice(type.length + 4));
  for (const [id, { status }] of findings) {
    check(!["CONFLICT", "UNKNOWN"].includes(status) || described("Unresolved requirement").join("\n").includes(id),
      `${id}: add an "Unresolved requirement" limitation that names ${id}`);
  }
  for (const path of ctx.changed) {
    check(limitationBody.includes(path), `${path} changed in the reviewed scope. Add an "Unresolved requirement" limitation that names the document`);
  }
  const key = value => value.replace(/\/$/, "");
  const tracked = [...base.files.keys()];
  const present = name => name.endsWith("/") ? tracked.some(path => path.startsWith(name))
    : tracked.some(path => path === name || path.startsWith(`${name}/`) || path.split("/").at(-1) === name);
  const missing = new Set();
  for (const line of described("Missing document")) {
    for (const [, name] of line.matchAll(/`([^`]+)`/g)) {
      check(!present(name), `Limitations: document is in the base revision: ${name}`);
      // A standard document has no path when it is absent. Its file name is sufficient.
      missing.add(key(name));
      if (!name.endsWith("/")) missing.add(name.split("/").at(-1));
    }
  }
  for (const name of standardDocuments) {
    check(present(name) || missing.has(key(name)), `Limitations: name ${name} in backticks in a "Missing document" limitation`);
  }

  const open = rows.some(({ Status }) => ["VIOLATION", "DEVIATION", "CONFLICT"].includes(Status));
  const unknown = rows.some(({ Status }) => Status === "UNKNOWN");
  const conclusion = open ? "FINDINGS PRESENT" : unknown || !rows.length ? "INCONCLUSIVE" : "NO FINDINGS";
  check(doc.items.get("Conclusion") === conclusion, `Conclusion must be ${conclusion}`);
  return file;
}

function main() {
  let args;
  let cwd;
  try {
    args = parseArgs({ allowPositionals: true, options: { repo: { type: "string" }, help: { type: "boolean", short: "h" } } });
    if (args.values.help) return console.log(usage);
    check(args.positionals.length === 1, "Provide one report file");
    cwd = realpathSync(args.values.repo ?? ".");
    check(lstatSync(cwd).isDirectory(), "--repo must identify a directory");
  } catch (error) {
    console.error(error.message + "\n" + usage);
    process.exitCode = 2;
    return;
  }
  const top = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" });
  if (top.status !== 0) {
    console.error("Repository not found. Run the validator inside a Git working tree or set --repo to a directory of one.\n" + usage);
    process.exitCode = 2;
    return;
  }
  try {
    const file = validate(resolve(cwd, args.positionals[0]), realpathSync(top.stdout.trim()));
    console.log(`PASS: report structure and references: ${file}`);
    console.log("NOTE: This result applies to the structure of the report and to its references only. It does not show that the implementation complies with the architecture. Human review is required for facts, classifications, and ASD-STE100.");
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  }
}

try {
  main();
} catch (error) {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
}
