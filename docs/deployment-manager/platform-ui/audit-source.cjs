#!/usr/bin/env node
/* Source inventory only. A reachable handler is not runtime persistence proof. */
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const ts = require('typescript');

const root = path.resolve(__dirname, '../../..');
const relative = file => path.relative(root, file).split(path.sep).join('/');
const tracked = cp.execFileSync('git', ['ls-files', 'apps/web', 'packages'], {cwd: root, encoding: 'utf8'}).trim().split('\n');
const sourcePaths = tracked.filter(file => /\.(?:[cm]?[jt]sx?)$/.test(file) && !/(?:^|\/)(?:tests?|node_modules)(?:\/|$)/.test(file));
const forms = [];
const editableComponents = [];
const browserStorage = [];
const cssSignals = [];
let parseErrors = 0;

function lineOf(sf, node) { return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1; }
function getAttributes(node) {
  const attrs = {};
  for (const attr of node.attributes.properties) {
    if (ts.isJsxAttribute(attr)) attrs[attr.name.getText()] = attr.initializer ? attr.initializer.getText() : 'true';
  }
  return attrs;
}
function methodsIn(text) {
  return [...new Set([...text.matchAll(/["'`](GET|POST|PUT|PATCH|DELETE)["'`]/g)].map(match => match[1]))].sort();
}
function routeCandidates(text) {
  return [...new Set([...text.matchAll(/["'`]([^"'`\n]{1,180})["'`]/g)].map(match => match[1]).filter(value =>
    value.startsWith('/api/') || /^(?:[A-Za-z0-9_-]+\/)+(?:[A-Za-z0-9_.?=-]+)?$/.test(value) ||
    /^(?:note|observation|encounter|triage)\.[a-z_]+$/.test(value)
  ))].slice(0, 100);
}
function networkCalls(text) {
  const sf = ts.createSourceFile('reachable.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const calls = [];
  function walk(node) {
    if (ts.isCallExpression(node) && /^(?:call|bff|fetch|send)$/.test(node.expression.getText(sf))) {
      const literalArguments = node.arguments.slice(0, 3).map(argument => ts.isStringLiteralLike(argument) ? argument.text : null);
      if (literalArguments.some(Boolean)) calls.push({client: node.expression.getText(sf), literalArguments, source: node.getText(sf).slice(0, 400)});
    }
    ts.forEachChild(node, walk);
  }
  walk(sf);
  return calls.slice(0, 100);
}
function referencedFunctionText(initialText, functions) {
  const names = new Set();
  let source = initialText;
  for (let depth = 0; depth < 4; depth++) {
    let added = '';
    for (const match of source.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      const name = match[1];
      if (!names.has(name) && functions.has(name)) {
        names.add(name);
        added += '\n' + functions.get(name);
      }
    }
    if (!added) break;
    source += added;
  }
  return {names: [...names], source};
}

for (const file of sourcePaths) {
  const absolute = path.join(root, file);
  const text = fs.readFileSync(absolute, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /\.tsx$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  parseErrors += sf.parseDiagnostics.length;
  const functions = new Map();
  function collect(node) {
    if (ts.isFunctionDeclaration(node) && node.name) functions.set(node.name.text, node.getText(sf));
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer &&
        (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) functions.set(node.name.text, node.initializer.getText(sf));
    ts.forEachChild(node, collect);
  }
  collect(sf);
  let editableControls = 0;
  let formsInFile = 0;
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf);
      const attrs = getAttributes(node);
      if (['input', 'textarea', 'select'].includes(tag) && !('disabled' in attrs) && !('readOnly' in attrs)) editableControls++;
      if (tag === 'form') {
        formsInFile++;
        const container = ts.isJsxOpeningElement(node) ? node.parent : node;
        const formText = container.getText(sf);
        const reachable = referencedFunctionText(formText, functions);
        const methods = methodsIn(reachable.source);
        const action = attrs.action || '';
        let classification = 'handler_requires_manual_review';
        if (file.endsWith('/StaffPreferences.tsx')) classification = 'explicit_nonclinical_browser_preferences';
        else if (action) classification = 'html_form_action';
        else if (methods.some(method => method !== 'GET')) classification = 'mutation_handler_source_present';
        else if (methods.includes('GET') || /(?:void\s+)?(?:load|read|search|showOpen|reload)\(/.test(attrs.onSubmit || '')) classification = 'query_or_filter_handler_source_present';
        forms.push({
          id: `${file}:${lineOf(sf, node)}`,
          path: file,
          line: lineOf(sf, node),
          classification,
          submitHandler: attrs.onSubmit || null,
          htmlAction: action || null,
          formMethod: attrs.method || null,
          namedHandlersResolved: reachable.names,
          httpMethodsInReachableSource: methods,
          backendRouteCandidates: routeCandidates(reachable.source),
          backendCallCandidates: networkCalls(reachable.source),
          routeEvidenceScope: 'form_and_same_file_named_functions_resolved_to_depth_four',
          draftPersistenceSignals: [...new Set([...reachable.source.matchAll(/\b(?:saveDraft|loadDraft|readDraft|writeDraft|createDraft|beforeunload|unsaved)\b|note\.(?:create_draft|write_draft|title_draft|set_section)/g)].map(match => match[0]))],
          recordPersistenceRuntimeVerified: false,
          draftPersistenceRuntimeVerified: false,
        });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (editableControls) {
    editableComponents.push({path: file, editableControlTags: editableControls, htmlForms: formsInFile,
      fileMethods: methodsIn(text), fileRouteCandidates: routeCandidates(text),
      fileNetworkCalls: networkCalls(text),
      hasBeforeUnload: text.includes('beforeunload'), hasSaveDraftSignal: /saveDraft|note\.write_draft|note\.create_draft/.test(text),
      persistenceReview: 'source_signals_only_no_runtime_claim'});
  }
  for (const match of text.matchAll(/(?:localStorage|sessionStorage)\.(?:getItem|setItem|removeItem)\s*\(/g)) {
    browserStorage.push({path: file, line: sf.getLineAndCharacterOfPosition(match.index).line + 1,
      operation: match[0].replace(/\s*\($/, ''), review: 'inspect_payload_scope_before_change'});
  }
}

for (const file of tracked.filter(file => file.endsWith('.css'))) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  for (const [index, line] of text.split('\n').entries()) {
    for (const [kind, expression] of [
      ['glow_or_shadow_candidate', /(?:text-shadow|drop-shadow|box-shadow)\s*:[^;}]*?(?!none)[^;}]+/i],
      ['scale_candidate', /transform\s*:\s*scale\s*\(/i],
      ['clipping_candidate', /overflow\s*:\s*hidden/i],
      ['noncanonical_palette_candidate', /#(?:204f63|245069|234c68|175179)\b/i],
    ]) {
      if (expression.test(line) && !/(?:shadow\s*:\s*none|drop-shadow\s*:\s*none)/i.test(line)) cssSignals.push({path: file, line: index + 1, kind, source: line.trim().slice(0, 600), status: 'source_review_required'});
    }
  }
}

const result = {
  apiVersion: 'medicuria.platform-ui.source-audit.v1',
  baselineCommit: cp.execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  scope: ['apps/web', 'packages'],
  method: 'TypeScript JSX AST over tracked source, same-file named call resolution to depth four, CSS source signals',
  exclusions: ['runtime/browser verification', 'API-to-PostgreSQL persistence proof', 'clinical acceptance', 'new SEDM application'],
  sourceFilesScanned: sourcePaths.length,
  parseDiagnostics: parseErrors,
  counts: {forms: forms.length, editableComponents: editableComponents.length, browserStorageOperations: browserStorage.length, cssSignals: cssSignals.length},
  interpretation: 'HTTP and handler source signals are pointers for verification. No missing save is inferred solely from a preventDefault-only form wrapper, and no successful persistence is inferred solely from an HTTP call. Query, authentication and print controls do not imply creation of a domain record. Unfinished-draft persistence is distinct from final record saving. Sensitive clinical drafts must use approved server-side scope and lifecycle, never generic browser storage.',
  forms,
  editableComponents,
  browserStorage,
  cssSignals,
};
fs.writeFileSync(path.join(__dirname, 'source-inventory.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({baselineCommit: result.baselineCommit, sourceFilesScanned: result.sourceFilesScanned, parseDiagnostics: parseErrors, ...result.counts}));
