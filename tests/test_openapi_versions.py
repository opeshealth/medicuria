"""Every OpenAPI contract is OpenAPI 3.1: version, no 3.0-only schema keywords, and the 3.1 document structure.
Static and offline; uses PyYAML only. Where the jsonschema package is importable each Schema Object is also checked against
the JSON Schema 2020-12 meta-schema that the package ships. Passing is not proof that a handler honours the contract."""
import json, pathlib, re, unittest, yaml
ROOT = pathlib.Path(__file__).resolve().parents[1]
CONTRACTS = ROOT / 'contracts/openapi'
# The seven contracts moved from 3.0.3 on 2026-12-12; each must stay present and declare its version.
MIGRATED = ('medicuria-m03-acuity-policy-v1.yaml', 'medicuria-m03-emergency-intake-v1.yaml', 'medicuria-m03-queue-annotations-v1.yaml',
            'medicuria-m03-triage-restricted-v1.yaml', 'medicuria-m040506-restricted-v1.json', 'medicuria-m05-note-signature-worklist-v1.json',
            'medicuria-m09-medication-administration-v1.json')
TOP_LEVEL = {'openapi', 'info', 'jsonSchemaDialect', 'servers', 'paths', 'webhooks', 'components', 'security', 'tags', 'externalDocs'}
METHODS = {'get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'}
PATH_ITEM = METHODS | {'$ref', 'summary', 'description', 'servers', 'parameters'}
JSON_TYPES = {'null', 'boolean', 'object', 'array', 'number', 'string', 'integer'}
# Schema keywords removed by 3.1 (3.0 and 2.0 spellings). In 3.1 they are silently ignored, so the schema stops allowing null.
REMOVED_KEYWORDS = ('nullable', 'x-nullable')
# Keywords whose value is one schema, a list of schemas, or a map of name -> schema.
ONE = ('items', 'additionalProperties', 'not', 'if', 'then', 'else', 'contains', 'propertyNames', 'unevaluatedItems', 'unevaluatedProperties')
MANY = ('allOf', 'anyOf', 'oneOf', 'prefixItems')
NAMED = ('properties', 'patternProperties', '$defs', 'dependentSchemas')
# file -> (the exact structure error, cause). A debt with a named cause, not a pass: correct the contract and delete the entry.
# The structure test fails as soon as an entry no longer matches, so a corrected contract cannot keep its exemption.
KNOWN_DEFECTS = {
    'medicuria-operations-m19-billing-v1.json': (
        "get /api/v1/operations/M19/billing/clearance/visits/{visitRef}: path parameter 'id' must be required and appear in the path",
        'Found 2026-12-12 when this test was written. BillingApi.visitClearance binds @PathVariable visitRef; the contract names the parameter id. '
        'Not part of the 3.0 to 3.1 syntax migration; left for the M19 owner.'),
}


class DuplicateKey(ValueError):
    pass


class StrictLoader(getattr(yaml, 'CSafeLoader', yaml.SafeLoader)):
    """yaml.safe_load keeps the last of two equal keys without a word; a contract must not rely on that."""


def _mapping(loader, node, deep=False):
    seen = set()
    for key_node, _ in node.value:
        if key_node.tag == 'tag:yaml.org,2002:merge':
            continue
        key = loader.construct_object(key_node, deep=True)
        if key in seen:
            raise DuplicateKey('duplicate key %r at line %d' % (key, key_node.start_mark.line + 1))
        seen.add(key)
    return yaml.constructor.SafeConstructor.construct_mapping(loader, node, deep)


StrictLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, lambda loader, node: _mapping(loader, node, True))


def _pairs(pairs):
    keys = [k for k, _ in pairs]
    twice = sorted({k for k in keys if keys.count(k) > 1})
    if twice:
        raise DuplicateKey('duplicate key(s) %s' % twice)
    return dict(pairs)


def parse(path):
    text = path.read_text(encoding='utf-8')
    return json.loads(text, object_pairs_hook=_pairs) if path.suffix == '.json' else yaml.load(text, Loader=StrictLoader)


def schema_roots(node, where=''):
    """(pointer, schema) for every place the OpenAPI document holds a Schema Object. Extensions and examples are data, not structure."""
    if isinstance(node, dict):
        for key, value in node.items():
            here = '%s/%s' % (where, key)
            if str(key).startswith('x-') or key in ('example', 'examples'):
                continue
            if key == 'schema' and isinstance(value, (dict, bool)):
                yield here, value
            elif key == 'schemas' and where == '/components' and isinstance(value, dict):
                for name, schema in value.items():
                    yield '%s/%s' % (here, name), schema
            else:
                yield from schema_roots(value, here)
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from schema_roots(value, '%s/%d' % (where, index))


def subschemas(schema, where):
    """The schema and every schema nested in it. Property names are names: a field called 'nullable' is not the keyword."""
    yield where, schema
    if not isinstance(schema, dict):
        return
    for key in ONE:
        if isinstance(schema.get(key), (dict, bool)):
            yield from subschemas(schema[key], '%s/%s' % (where, key))
    for key in MANY:
        for index, value in enumerate(schema.get(key) or []):
            yield from subschemas(value, '%s/%s/%d' % (where, key, index))
    for key in NAMED:
        for name, value in (schema.get(key) or {}).items():
            yield from subschemas(value, '%s/%s/%s' % (where, key, name))


def refs(node, where=''):
    if isinstance(node, dict):
        for key, value in node.items():
            if str(key).startswith('x-') or key in ('example', 'examples', 'default', 'enum', 'const'):
                continue
            if key == '$ref' and isinstance(value, str):
                yield where, value
            else:
                yield from refs(value, '%s/%s' % (where, key))
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from refs(value, '%s/%d' % (where, index))


def resolves(document, ref):
    node = document
    for part in ref[2:].split('/'):
        part = part.replace('~1', '/').replace('~0', '~')
        if not isinstance(node, dict) or part not in node:
            return False
        node = node[part]
    return True


def structure_errors(d):
    """Dependency-free reading of the OpenAPI 3.1.0 document structure (OpenAPI Object, Paths, Operations, Parameters, Responses, Schemas)."""
    errors = []
    if not isinstance(d, dict):
        return ['document is not a mapping']
    for key in d:
        if key not in TOP_LEVEL and not str(key).startswith('x-'):
            errors.append('unknown top-level field %r' % key)
    info = d.get('info')
    if not isinstance(info, dict) or not isinstance(info.get('title'), str) or not isinstance(info.get('version'), str):
        errors.append('info needs a string title and a string version')
    if not any(isinstance(d.get(k), dict) for k in ('paths', 'components', 'webhooks')):
        errors.append('one of paths, components or webhooks is required')
    for path, item in (d.get('paths') or {}).items():
        if str(path).startswith('x-'):
            continue
        if not str(path).startswith('/'):
            errors.append('path %r does not start with /' % path)
        if not isinstance(item, dict):
            errors.append('path %r is not a mapping' % path)
            continue
        templated = set(re.findall(r'\{([^}]+)\}', str(path)))
        for key, op in item.items():
            if str(key).startswith('x-'):
                continue
            if key not in PATH_ITEM:
                errors.append('%s: unknown path item field %r' % (path, key))
            if key not in METHODS:
                continue
            if not isinstance(op, dict):
                errors.append('%s %s is not a mapping' % (key, path))
                continue
            for code, response in (op.get('responses') or {}).items():
                if not re.fullmatch(r'default|[1-5](\d\d|XX)', str(code)):
                    errors.append('%s %s: response key %r is not a status code' % (key, path, code))
                if not isinstance(code, str):
                    errors.append('%s %s: response key %r must be a quoted string' % (key, path, code))
                if not isinstance(response, dict) or not ('$ref' in response or isinstance(response.get('description'), str)):
                    errors.append('%s %s: response %s needs a description' % (key, path, code))
            for p in list(item.get('parameters') or []) + list(op.get('parameters') or []):
                if not isinstance(p, dict):
                    errors.append('%s %s: a parameter is not a mapping' % (key, path))
                elif '$ref' not in p:
                    if not isinstance(p.get('name'), str) or p.get('in') not in ('query', 'header', 'path', 'cookie'):
                        errors.append('%s %s: parameter %r needs a name and a valid "in"' % (key, path, p.get('name')))
                    elif p['in'] == 'path' and (p.get('required') is not True or p['name'] not in templated):
                        errors.append('%s %s: path parameter %r must be required and appear in the path' % (key, path, p['name']))
                    if 'type' in p:
                        errors.append('%s %s: parameter %r carries a 2.0-style type outside schema' % (key, path, p.get('name')))
    for where, ref in refs(d):
        if ref.startswith('#/') and not resolves(d, ref):
            errors.append('%s: $ref %s does not resolve' % (where or '/', ref))
    for root, schema in schema_roots(d):
        for where, s in subschemas(schema, root):
            if not isinstance(s, dict):
                if not isinstance(s, bool):
                    errors.append('%s: a schema is a mapping or a boolean' % where)
                continue
            for removed in REMOVED_KEYWORDS:
                if removed in s:
                    errors.append('%s: %s is not an OpenAPI 3.1 keyword; use a type list with "null"' % (where, removed))
            if 'type' in s:
                types = s['type'] if isinstance(s['type'], list) else [s['type']]
                if not types or len(set(map(str, types))) != len(types) or any(t not in JSON_TYPES for t in types):
                    errors.append('%s: type %r is not a JSON Schema 2020-12 type or list of types' % (where, s['type']))
            for bound in ('exclusiveMinimum', 'exclusiveMaximum'):
                if isinstance(s.get(bound), bool):
                    errors.append('%s: %s must be a number in 3.1, not a boolean' % (where, bound))
    return errors


def contract_files():
    return sorted(p for p in CONTRACTS.iterdir() if p.is_file() and p.suffix in ('.json', '.yaml', '.yml'))


class OpenApiVersions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = contract_files()
        cls.documents, cls.unreadable = {}, {}
        for path in cls.files:
            try:
                cls.documents[path.name] = parse(path)
            except (ValueError, yaml.YAMLError) as problem:
                cls.unreadable[path.name] = str(problem)
        # A file that is not a mapping is reported by the parse test; the other tests read the OpenAPI documents only.
        cls.openapi = {name: d for name, d in cls.documents.items() if isinstance(d, dict) and 'openapi' in d}

    def test_every_contract_file_parses_without_duplicate_keys(self):
        self.assertGreaterEqual(len(self.files), len(MIGRATED))
        self.assertEqual(self.unreadable, {})
        for name, d in self.documents.items():
            with self.subTest(name):
                self.assertIsInstance(d, dict)

    def test_every_declared_version_is_3_1(self):
        for name in MIGRATED:
            self.assertIn(name, self.openapi)
        for name, d in self.openapi.items():
            with self.subTest(name):
                self.assertIsInstance(d['openapi'], str)
                self.assertRegex(d['openapi'], r'^3\.1\.\d+$')

    def test_no_schema_uses_the_removed_nullable_keyword(self):
        for name, d in self.documents.items():
            with self.subTest(name):
                found = [where for root, schema in schema_roots(d) for where, s in subschemas(schema, root)
                         if isinstance(s, dict) and any(k in s for k in REMOVED_KEYWORDS)]
                self.assertEqual(found, [])

    def test_every_contract_has_the_3_1_structure(self):
        for name, d in self.openapi.items():
            with self.subTest(name):
                errors = structure_errors(d)
                if name in KNOWN_DEFECTS:
                    self.assertIn(KNOWN_DEFECTS[name][0], errors, 'corrected: delete the KNOWN_DEFECTS entry')
                    errors.remove(KNOWN_DEFECTS[name][0])
                self.assertEqual(errors, [])
        self.assertTrue(all(cause.strip() for _, cause in KNOWN_DEFECTS.values()))
        self.assertEqual(sorted(set(KNOWN_DEFECTS) - set(self.openapi)), [])

    def test_every_schema_is_valid_json_schema_2020_12(self):
        try:
            from jsonschema import Draft202012Validator
        except ImportError:
            self.skipTest('jsonschema is not installed; the dependency-free structure test above still ran')
        meta = Draft202012Validator(Draft202012Validator.META_SCHEMA)
        verdicts = {}  # the same schema text is repeated many times across operations; judge each text once

        def problems(schema):
            text = json.dumps(schema, sort_keys=True)
            if text not in verdicts:
                verdicts[text] = [problem.message for problem in meta.iter_errors(schema)]
            return verdicts[text]
        for name, d in self.openapi.items():
            with self.subTest(name):
                invalid = ['%s: %s' % (where, message) for where, schema in schema_roots(d) for message in problems(schema)]
                self.assertEqual(invalid, [])

    def test_the_checks_detect_what_they_claim(self):
        doc = {'openapi': '3.1.0', 'info': {'title': 't', 'version': '1'}, 'paths': {'/a/{id}': {'get': {
            'parameters': [{'name': 'id', 'in': 'path', 'required': True, 'schema': {'type': 'string'}}],
            'responses': {'200': {'description': 'ok', 'content': {'application/json': {'schema': {'type': 'object', 'properties': {
                'nullable': {'type': 'boolean'}, 'name': {'type': ['string', 'null']}}}}}}}}}}}
        self.assertEqual(structure_errors(doc), [])
        props = doc['paths']['/a/{id}']['get']['responses']['200']['content']['application/json']['schema']['properties']
        for mutate, expected in (
                (lambda: props['name'].update(type='string', nullable=True), 'nullable is not an OpenAPI 3.1 keyword'),
                (lambda: props['name'].update(type=['string', None]), 'is not a JSON Schema 2020-12 type'),
                (lambda: props['name'].update(type='file'), 'is not a JSON Schema 2020-12 type'),
                (lambda: props['name'].update(type='integer', exclusiveMinimum=True), 'must be a number in 3.1'),
                (lambda: props['name'].update({'$ref': '#/components/schemas/Missing'}), 'does not resolve'),
                (lambda: doc['paths']['/a/{id}']['get']['responses']['200'].pop('description'), 'needs a description'),
                (lambda: doc['paths']['/a/{id}']['get']['parameters'][0].pop('required'), 'must be required'),
                (lambda: doc.update(swagger='2.0'), 'unknown top-level field')):
            saved = json.dumps(doc)
            mutate()
            self.assertTrue(any(expected in e for e in structure_errors(doc)), expected)
            doc.clear()
            doc.update(json.loads(saved))
            props = doc['paths']['/a/{id}']['get']['responses']['200']['content']['application/json']['schema']['properties']
        with self.assertRaises(DuplicateKey):
            yaml.load('a: 1\na: 2\n', Loader=StrictLoader)
        with self.assertRaises(DuplicateKey):
            json.loads('{"a":1,"a":2}', object_pairs_hook=_pairs)
        self.assertEqual(yaml.load("a: &x {b: 1}\nc: *x\nd: [string, 'null']\n", Loader=StrictLoader), {'a': {'b': 1}, 'c': {'b': 1}, 'd': ['string', 'null']})


if __name__ == '__main__':
    unittest.main()
