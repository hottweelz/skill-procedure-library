#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPORT_MANIFEST = 'provenance/export-manifest.json';
const FILE_MODE = 0o644;
const EXECUTABLE_MODE = 0o755;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HASH = /^[a-f0-9]{64}$/;
const UTF8 = new TextDecoder('utf-8', { fatal: true });
const FORBIDDEN_DIRECTORIES = new Set(['.git', '.svn', '.hg', 'node_modules', '.venv', '__pycache__']);
const SECRET_NAMES = [
  /^\.env(?:\.(?!(?:example|sample|template)$).+)?$/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)(?:\.pub)?$/i,
  /^(?:credentials|secrets?|service[-_.]?account|auth[-_.]?token)\.json$/i,
  /\.(?:key|p12|pfx|jks)$/i
];
const PRIVATE_PATHS = [
  /\/Users\/[^/\s]+\/(?:Projects|\.codex|\.agents|\.claude|\.copilot|\.gemini)(?:\/|\b)/i,
  /\/home\/[^/\s]+\/(?:Projects|\.codex|\.agents|\.claude|\.copilot|\.gemini)(?:\/|\b)/i,
  /[A-Za-z]:\\Users\\[^\\\s]+\\(?:Projects|\.codex|\.agents|\.claude|\.copilot|\.gemini)(?:\\|\b)/i,
  /Global Skills, Rules, Agents, ETC/i,
  /external_generated_from_canonical_ai\s*:\s*true/i,
  /canonical_source\s*:/i,
  /\brule[\s_-]*first\b/i,
  /\bamfss\b/i,
  /\bgo[\s_-]*high[\s_-]*level\b/i,
  /\bfirestop[\s_-]*chatbot\b/i
];
const SECRET_PATTERNS = [
  /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----[\s\S]{80,}?-----END (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/g,
  /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g
];
const EXAMPLE_SECRET = /(?:example|x{4,}|placeholder|redacted|dummy|abcdef|exposed|sample|fake|your[-_]?|test[-_]?)/i;
const ALLOWED_TRANSFORMS = new Set([
  'remove-canonical-import-envelope',
  'remove-unbundled-relative-link',
  'replace-private-home-prefix',
  'rewrite-portable-relative-link'
]);

function fail(message) {
  throw new Error(`Public skill repository validation failed: ${message}`);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function compareUtf8(left, right) {
  return Buffer.compare(Buffer.from(left, 'utf8'), Buffer.from(right, 'utf8'));
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
  }
  return value;
}

function canonicalJson(value) {
  return `${JSON.stringify(canonicalize(value), null, 2)}\n`;
}

function safePath(relativePath) {
  if (typeof relativePath !== 'string' || !relativePath || relativePath.includes('\0')
    || relativePath.includes('\\') || path.posix.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath)
    || relativePath.normalize('NFC') !== relativePath) fail(`unsafe path: ${JSON.stringify(relativePath)}`);
  const segments = relativePath.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) fail(`unsafe path: ${relativePath}`);
  for (const segment of segments) {
    if (FORBIDDEN_DIRECTORIES.has(segment)) fail(`forbidden directory: ${relativePath}`);
  }
  const basename = segments.at(-1);
  if (basename === '.DS_Store' || SECRET_NAMES.some((pattern) => pattern.test(basename))) {
    fail(`unsafe secret or cache filename: ${relativePath}`);
  }
  if (segments.some((segment, index) => segment === 'references' && segments[index + 1] === 'source')) {
    fail(`internal reconstruction path was exported: ${relativePath}`);
  }
  return segments;
}

function regularFile(relativePath) {
  const absolute = path.join(ROOT, ...safePath(relativePath));
  const stat = fs.lstatSync(absolute);
  if (stat.isSymbolicLink() || !stat.isFile()) fail(`expected a regular non-symlink file: ${relativePath}`);
  return { absolute, stat, buffer: fs.readFileSync(absolute) };
}

function readCanonicalJson(relativePath) {
  const { buffer } = regularFile(relativePath);
  let text;
  let value;
  try { text = UTF8.decode(buffer); } catch (error) { fail(`${relativePath} is not UTF-8: ${error.message}`); }
  try { value = JSON.parse(text); } catch (error) { fail(`${relativePath} is not JSON: ${error.message}`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${relativePath} must be a JSON object`);
  if (text !== canonicalJson(value)) fail(`${relativePath} is not canonical JSON`);
  return value;
}

function scanContent(relativePath, buffer) {
  let text;
  try { text = UTF8.decode(buffer); } catch { text = buffer.toString('latin1'); }
  if (relativePath !== 'scripts/validate.mjs' && PRIVATE_PATHS.some((pattern) => pattern.test(text))) {
    fail(`local or private path marker: ${relativePath}`);
  }
  for (const pattern of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (!EXAMPLE_SECRET.test(match[0])) fail(`secret-like content: ${relativePath}`);
      if (!pattern.global) break;
    }
  }
}

function walkTree() {
  const files = new Map();
  const directories = new Set();
  const rootStat = fs.lstatSync(ROOT);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory() || (rootStat.mode & 0o777) !== EXECUTABLE_MODE) {
    fail('repository root must be a mode-0755 non-symlink directory');
  }
  function visit(directory, relativeDirectory = '') {
    const entries = fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => compareUtf8(a.name, b.name));
    for (const entry of entries) {
      if (!relativeDirectory && entry.name === '.git') continue;
      const relativePath = relativeDirectory ? `${relativeDirectory}/${entry.name}` : entry.name;
      safePath(relativePath);
      const absolute = path.join(directory, entry.name);
      const stat = fs.lstatSync(absolute);
      if (stat.isSymbolicLink()) fail(`symlink is forbidden: ${relativePath}`);
      if (stat.isDirectory()) {
        if ((stat.mode & 0o777) !== EXECUTABLE_MODE) fail(`directory mode is not 0755: ${relativePath}`);
        directories.add(relativePath);
        visit(absolute, relativePath);
      } else if (stat.isFile()) {
        const buffer = fs.readFileSync(absolute);
        files.set(relativePath, { stat, buffer });
        scanContent(relativePath, buffer);
      } else {
        fail(`special file is forbidden: ${relativePath}`);
      }
    }
  }
  visit(ROOT);
  return { files, directories };
}

function validateExportManifest(manifest, tree) {
  if (manifest.schemaVersion !== 1 || manifest.selfExcludedFromFiles !== EXPORT_MANIFEST
    || !HASH.test(manifest.sourceReleaseManifestSha256) || !HASH.test(manifest.sourceReleaseAggregateSha256)
    || !HASH.test(manifest.aggregateSha256) || !Array.isArray(manifest.files)) fail('invalid export manifest header');
  const byPath = new Map();
  let previous = null;
  const aggregate = crypto.createHash('sha256');
  for (const entry of manifest.files) {
    if (!entry || typeof entry !== 'object') fail('invalid export manifest entry');
    safePath(entry.path);
    if (entry.path === EXPORT_MANIFEST || byPath.has(entry.path)) fail(`duplicate or self-listed manifest path: ${entry.path}`);
    if (previous !== null && compareUtf8(previous, entry.path) >= 0) fail('export manifest paths are not strictly sorted');
    previous = entry.path;
    if ((entry.mode !== FILE_MODE && entry.mode !== EXECUTABLE_MODE) || !Number.isSafeInteger(entry.bytes)
      || entry.bytes < 0 || !HASH.test(entry.sha256)) fail(`invalid export manifest metadata: ${entry.path}`);
    const actual = tree.files.get(entry.path);
    if (!actual || actual.buffer.byteLength !== entry.bytes || (actual.stat.mode & 0o777) !== entry.mode
      || sha256(actual.buffer) !== entry.sha256) fail(`manifest mismatch: ${entry.path}`);
    byPath.set(entry.path, entry);
    aggregate.update(entry.path, 'utf8');
    aggregate.update('\0');
    aggregate.update(String(entry.mode));
    aggregate.update('\0');
    aggregate.update(String(entry.bytes));
    aggregate.update('\0');
    aggregate.update(entry.sha256);
    aggregate.update('\n');
  }
  const actualWithoutSelf = [...tree.files.keys()].filter((name) => name !== EXPORT_MANIFEST);
  if (actualWithoutSelf.length !== manifest.files.length || actualWithoutSelf.some((name) => !byPath.has(name))) {
    fail('repository file set differs from export manifest');
  }
  if (aggregate.digest('hex') !== manifest.aggregateSha256) fail('export aggregate hash mismatch');
  const self = tree.files.get(EXPORT_MANIFEST);
  if (!self || (self.stat.mode & 0o777) !== FILE_MODE) fail('export manifest must be a mode-0644 regular file');
  return byPath;
}

function decodeYamlScalar(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try { return JSON.parse(trimmed); } catch { return trimmed.slice(1, -1); }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) return trimmed.slice(1, -1).replace(/''/g, "'");
  return trimmed;
}

function skillFrontmatter(relativePath, buffer) {
  let text;
  try { text = UTF8.decode(buffer); } catch (error) { fail(`${relativePath} is not UTF-8: ${error.message}`); }
  if (!text.startsWith('---\n')) fail(`${relativePath} has no YAML frontmatter`);
  const end = text.indexOf('\n---\n', 4);
  if (end === -1) fail(`${relativePath} has unclosed YAML frontmatter`);
  const fields = {};
  for (const line of text.slice(4, end).split('\n')) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_-]*):\s*(.*)$/);
    if (match) fields[match[1]] = decodeYamlScalar(match[2]);
  }
  return fields;
}

function validateProvenance(sources, aliases, manifestByPath, tree) {
  if (sources.schemaVersion !== 1 || !sources.exportPolicy || !sources.frozenRelease || !sources.counts
    || !Array.isArray(sources.skills)) fail('invalid provenance document');
  if (sources.exportPolicy.eligibleDecision !== 'allow-with-notices'
    || sources.exportPolicy.conditionalAndExcludedLineageExported !== false
    || sources.exportPolicy.internalReconstructionPath !== 'references/source') fail('unsafe public export policy');
  if (!HASH.test(sources.frozenRelease.manifestSha256) || !HASH.test(sources.frozenRelease.aggregateSha256)) {
    fail('invalid frozen release hashes in provenance');
  }
  if (sources.counts.skills !== sources.skills.length || aliases.schemaVersion !== 1
    || !aliases.aliases || typeof aliases.aliases !== 'object' || Array.isArray(aliases.aliases)) fail('invalid public counts or aliases');

  const skillIds = new Set();
  const sourceIds = new Set();
  const upstreams = new Set();
  const packageFiles = new Set();
  const expectedAliases = {};
  const licenseCounts = {};
  for (const skill of sources.skills) {
    if (!skill || !ID.test(skill.id) || skillIds.has(skill.id) || skill.packagePath !== `skills/${skill.id}`
      || !Array.isArray(skill.sources) || !skill.sources.length || !Array.isArray(skill.files)
      || !Array.isArray(skill.aliases)) fail('invalid or duplicate public skill provenance');
    skillIds.add(skill.id);
    licenseCounts[skill.licenseExpression] = (licenseCounts[skill.licenseExpression] ?? 0) + 1;
    const lineageLicenses = new Set();
    for (const source of skill.sources) {
      if (!source || !ID.test(source.id) || source.exportDecision !== 'allow-with-notices'
        || (source.license !== 'MIT' && source.license !== 'Apache-2.0')
        || typeof source.upstream !== 'string' || !source.upstream.startsWith('https://github.com/')
        || !HASH.test(source.canonicalSha256) || !HASH.test(source.underlyingContentSha256)) {
        fail(`invalid or non-exportable lineage: ${skill.id}`);
      }
      sourceIds.add(source.id);
      upstreams.add(source.upstream);
      lineageLicenses.add(source.license);
    }
    if ([...lineageLicenses].sort(compareUtf8).join(' AND ') !== skill.licenseExpression) {
      fail(`license expression differs from lineage: ${skill.id}`);
    }

    for (const alias of skill.aliases) {
      if (!ID.test(alias) || Object.hasOwn(expectedAliases, alias)) fail(`invalid or duplicate alias: ${alias}`);
      expectedAliases[alias] = skill.id;
    }
    for (const file of skill.files) {
      if (!file || typeof file.path !== 'string') fail(`invalid file provenance: ${skill.id}`);
      safePath(file.path);
      const publicPath = `${skill.packagePath}/${file.path}`;
      if (packageFiles.has(publicPath) || !manifestByPath.has(publicPath) || !HASH.test(file.sourceSha256)
        || !HASH.test(file.outputSha256) || file.outputSha256 !== manifestByPath.get(publicPath).sha256
        || file.bytes !== manifestByPath.get(publicPath).bytes || file.mode !== manifestByPath.get(publicPath).mode
        || !Array.isArray(file.transformations) || file.transformations.some((item) => !ALLOWED_TRANSFORMS.has(item))) {
        fail(`invalid package file provenance: ${publicPath}`);
      }
      if (file.legalFilePreservedByteExact && file.sourceSha256 !== file.outputSha256) {
        fail(`legal file bytes were changed: ${publicPath}`);
      }
      packageFiles.add(publicPath);
    }
    const skillFile = tree.files.get(`${skill.packagePath}/SKILL.md`);
    if (!skillFile) fail(`missing SKILL.md: ${skill.id}`);
    const fields = skillFrontmatter(`${skill.packagePath}/SKILL.md`, skillFile.buffer);
    if (fields.name !== skill.id || fields.id !== skill.id || fields.license !== skill.licenseExpression) {
      fail(`SKILL.md identity or license mismatch: ${skill.id}`);
    }
  }

  const packageDirs = [...tree.directories].filter((name) => /^skills\/[^/]+$/.test(name));
  if (packageDirs.length !== skillIds.size || packageDirs.some((name) => !skillIds.has(name.slice(7)))) {
    fail('skills directory set differs from provenance');
  }
  const manifestPackageFiles = [...manifestByPath.keys()].filter((name) => name.startsWith('skills/'));
  if (manifestPackageFiles.length !== packageFiles.size || manifestPackageFiles.some((name) => !packageFiles.has(name))) {
    fail('package file set differs from provenance');
  }

  const aliasEntries = Object.entries(aliases.aliases);
  if (aliasEntries.length !== Object.keys(expectedAliases).length) fail('alias count differs from provenance');
  for (const [alias, target] of aliasEntries) {
    if (!ID.test(alias) || !ID.test(target) || alias === target || skillIds.has(alias) || !skillIds.has(target)
      || Object.hasOwn(aliases.aliases, target) || expectedAliases[alias] !== target) fail(`invalid direct alias: ${alias}`);
  }
  if (sources.counts.sourceLineages !== sourceIds.size || sources.counts.aliases !== aliasEntries.length
    || sources.counts.upstreams !== upstreams.size
    || JSON.stringify(sources.counts.licenses) !== JSON.stringify(canonicalize(licenseCounts))) {
    fail('provenance aggregate counts differ from records');
  }
  return { skillIds, sourceIds, aliasEntries };
}

function plausibleTarget(rawTarget) {
  const target = rawTarget.trim().replace(/^<|>$/g, '');
  return /^(?:https?:|mailto:|data:|#|\/|~\/|\$|\{|<|\.{1,2}\/)/i.test(target)
    || target.includes('/') || /\.[A-Za-z0-9]{1,12}(?:[?#].*)?$/.test(target);
}

function markdownTargets(text) {
  const targets = [];
  let fence = null;
  for (const line of text.split(/\r?\n/)) {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (marker) {
      if (fence && marker[1][0] === fence.marker && marker[1].length >= fence.length) fence = null;
      else if (!fence) fence = { marker: marker[1][0], length: marker[1].length };
      continue;
    }
    if (fence) continue;
    const visible = line.replace(/(`+)[\s\S]*?\1/g, '');
    for (const match of visible.matchAll(/!?\[[^\]\n]*\]\(([^)]+)\)/g)) targets.push(match[1]);
    const definition = visible.match(/^\s{0,3}\[[^\]\n]+\]:\s+(\S+)/);
    if (definition && plausibleTarget(definition[1])) targets.push(definition[1]);
    for (const match of visible.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) targets.push(match[1]);
  }
  return targets;
}

function validateLinks(tree) {
  let checked = 0;
  for (const [relativePath, record] of tree.files) {
    if (!relativePath.toLowerCase().endsWith('.md')) continue;
    let text;
    try { text = UTF8.decode(record.buffer); } catch { fail(`Markdown is not UTF-8: ${relativePath}`); }
    for (const raw of markdownTargets(text)) {
      let target = raw.trim().replace(/^<|>$/g, '').split(/\s+["']/)[0];
      if (!target || /^(?:https?:|mailto:|data:|#|\/|~\/|\$|\{|<)/i.test(target)) continue;
      target = target.split('#')[0].split('?')[0];
      if (!target || /[*{}]/.test(target)) continue;
      try { target = decodeURIComponent(target); } catch { fail(`invalid encoded link in ${relativePath}: ${raw}`); }
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(relativePath), target)).replace(/\/+$/, '');
      checked += 1;
      if (resolved === '..' || resolved.startsWith('../') || path.posix.isAbsolute(resolved)
        || (!tree.files.has(resolved) && !tree.directories.has(resolved))) {
        fail(`broken relative link in ${relativePath}: ${raw}`);
      }
    }
  }
  return checked;
}

function validateRootLicenseDocs() {
  const readme = regularFile('README.md').buffer.toString('utf8');
  const license = regularFile('LICENSE.md').buffer.toString('utf8');
  const policy = regularFile('FINDERS_KEEPERS_POLICY.md').buffer.toString('utf8');
  const method = regularFile('METHODOLOGY.md').buffer.toString('utf8');
  const attributes = regularFile('.gitattributes').buffer.toString('utf8');
  const ignore = regularFile('.gitignore').buffer.toString('utf8');
  if (!/mixed-license collection/i.test(readme) || !/No single license applies/i.test(license)
    || !/No blanket MIT grant/i.test(license) || !/public visibility waives copyright/i.test(policy)
    || !/developers\.openai\.com\/api\/docs\/guides\/latest-model/.test(method)
    || !/developers\.openai\.com\/api\/docs\/guides\/prompt-engineering/.test(method)
    || attributes !== '* -text\n' || ignore !== '.DS_Store\n') {
    fail('root licensing, policy, or methodology documents are incomplete');
  }
}

function validate() {
  const tree = walkTree();
  const manifest = readCanonicalJson(EXPORT_MANIFEST);
  const manifestByPath = validateExportManifest(manifest, tree);
  const sources = readCanonicalJson('provenance/sources.json');
  const aliases = readCanonicalJson('aliases.json');
  const records = validateProvenance(sources, aliases, manifestByPath, tree);
  const checkedLinks = validateLinks(tree);
  validateRootLicenseDocs();
  return {
    status: 'PASS',
    skills: records.skillIds.size,
    sources: records.sourceIds.size,
    aliases: records.aliasEntries.length,
    files: tree.files.size,
    checkedRelativeLinks: checkedLinks,
    aggregateSha256: manifest.aggregateSha256
  };
}

try {
  process.stdout.write(canonicalJson(validate()));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
