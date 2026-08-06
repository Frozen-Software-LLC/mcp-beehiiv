#!/usr/bin/env node
/**
 * Generates src/generatedTools.ts from openapi/api-reference.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const specPath = path.join(root, 'openapi', 'api-reference.json');
const outPath = path.join(root, 'src', 'generatedTools.ts');

const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));

function cleanSummary(text) {
  return String(text ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\bOAuth Scope:\s*[\w:/-]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildDescription(method, pathTemplate, summary, description) {
  const base = cleanSummary(summary ?? description ?? `${method.toUpperCase()} ${pathTemplate}`);
  const upper = method.toUpperCase();
  let hint = 'Writes or changes Beehiiv data.';
  if (upper === 'GET') hint = 'Read-only. Prefer a tight limit when listing.';
  else if (upper === 'DELETE') hint = 'Destructive delete — requires confirm:true.';
  else if (upper === 'POST') hint = 'Creates or triggers a write.';
  else if (upper === 'PUT' || upper === 'PATCH') hint = 'Updates existing data.';
  return `${base} [${upper} ${pathTemplate}] ${hint}`;
}

function lookupRef(ref) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) {
    return undefined;
  }
  const parts = ref.slice(2).split('/');
  let node = spec;
  for (const part of parts) {
    const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node == null || typeof node !== 'object' || !(key in node)) {
      return undefined;
    }
    node = node[key];
  }
  return node;
}

function openapiTypeToJsonSchema(schema, seen = new Set()) {
  if (!schema) return { type: 'string' };

  if (schema.$ref) {
    if (seen.has(schema.$ref)) {
      return { type: 'object', additionalProperties: true };
    }
    const resolved = lookupRef(schema.$ref);
    if (!resolved) {
      return { type: 'string' };
    }
    seen.add(schema.$ref);
    const converted = openapiTypeToJsonSchema(resolved, seen);
    seen.delete(schema.$ref);
    return converted;
  }

  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    const merged = { type: 'object', properties: {}, required: [] };
    for (const part of schema.allOf) {
      const converted = openapiTypeToJsonSchema(part, seen);
      if (converted.type === 'object' && converted.properties) {
        Object.assign(merged.properties, converted.properties);
        if (Array.isArray(converted.required)) {
          merged.required.push(...converted.required);
        }
      } else if (converted.type && converted.type !== 'object') {
        return converted;
      }
    }
    if (merged.required.length === 0) delete merged.required;
    else merged.required = [...new Set(merged.required)];
    return merged;
  }

  if (schema.type === 'array') {
    return {
      type: 'array',
      items: openapiTypeToJsonSchema(schema.items ?? { type: 'string' }, seen),
    };
  }
  if (schema.type === 'integer' || schema.type === 'number') return { type: 'number' };
  if (schema.type === 'boolean') return { type: 'boolean' };
  if (schema.type === 'object' || schema.properties) {
    const props = {};
    const required = [];
    for (const [key, val] of Object.entries(schema.properties ?? {})) {
      props[key] = openapiTypeToJsonSchema(val, seen);
      if ((schema.required ?? []).includes(key)) required.push(key);
    }
    return {
      type: 'object',
      properties: props,
      ...(required.length ? { required } : {}),
      additionalProperties: schema.additionalProperties !== false,
    };
  }
  if (schema.enum) return { type: 'string', enum: schema.enum };
  if (schema.type === 'string' || schema.title) return { type: 'string' };
  return { type: 'string' };
}

function paramToProperty(param) {
  const schema = param.schema ?? { type: 'string' };
  const prop = openapiTypeToJsonSchema(schema);
  if (param.description) prop.description = cleanSummary(param.description);
  else if (schema.description) prop.description = cleanSummary(schema.description);
  return prop;
}

const tools = [];

for (const [pathTemplate, methods] of Object.entries(spec.paths ?? {})) {
  for (const [method, op] of Object.entries(methods)) {
    if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
    if (!op || typeof op !== 'object' || Array.isArray(op)) continue;

    const tag = (op.tags?.[0] ?? 'misc').replace(/^subpackage_/, '');
    const opId = String(op.operationId ?? method).replace(/-/g, '_');
    const name = `${tag}_${opId}`;

    const properties = {};
    const required = [];

    for (const param of op.parameters ?? []) {
      if (param.in === 'header') continue;

      const key = param.name;
      const prop = paramToProperty(param);

      if (key === 'publicationId') {
        const hint =
          'Optional when BEEHIIV_PUBLICATION_ID is set on the server; otherwise required.';
        prop.description = prop.description ? `${prop.description} ${hint}` : hint;
      }

      properties[key] = prop;
      if (key === 'publicationId') continue;
      if (param.in === 'path' || param.required) required.push(key);
    }

    const bodySchema = op.requestBody?.content?.['application/json']?.schema;
    if (bodySchema) {
      properties.body = {
        ...openapiTypeToJsonSchema(bodySchema),
        description: 'JSON request body',
      };
      if (['post', 'put', 'patch'].includes(method)) required.push('body');
    }

    if (method === 'delete') {
      properties.confirm = {
        type: 'boolean',
        description: 'Must be true to execute this destructive delete.',
      };
      required.push('confirm');
    }

    const inputSchema = {
      type: 'object',
      properties,
      ...(required.length ? { required } : {}),
    };

    tools.push({
      name,
      description: buildDescription(method, pathTemplate, op.summary, op.description),
      method: method.toUpperCase(),
      pathTemplate,
      inputSchema,
    });
  }
}

tools.sort((a, b) => a.name.localeCompare(b.name));

const header = `/* eslint-disable */
// AUTO-GENERATED by scripts/generate-tools.mjs — do not edit manually.

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface BeehiivToolDefinition {
  name: string;
  description: string;
  method: HttpMethod;
  pathTemplate: string;
  inputSchema: Record<string, unknown>;
}

export const BEEHIIV_TOOLS: BeehiivToolDefinition[] = `;

fs.writeFileSync(outPath, `${header}${JSON.stringify(tools, null, 2)};\n`);
console.log(`Wrote ${tools.length} tools to ${outPath}`);
