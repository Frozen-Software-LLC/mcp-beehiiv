import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";

const ajv = new Ajv({
	allErrors: true,
	coerceTypes: false,
	allowUnionTypes: true,
	strict: false,
});

const cache = new Map<string, ValidateFunction>();

function formatErrors(errors: ErrorObject[] | null | undefined): string {
	if (!errors?.length) return "Invalid arguments";
	return errors
		.map((err) => {
			const path = err.instancePath || "/";
			return `${path} ${err.message ?? "invalid"}`.trim();
		})
		.join("; ");
}

function cacheKey(toolName: string, schema: Record<string, unknown>): string {
	// Schema is mutated per-call (confirm / publicationId required). Key must include that.
	const required = Array.isArray(schema.required)
		? [...(schema.required as string[])].sort()
		: [];
	const props =
		schema.properties && typeof schema.properties === "object"
			? Object.keys(schema.properties as Record<string, unknown>).sort()
			: [];
	return `${toolName}::req=${required.join(",")}::props=${props.join(",")}`;
}

/**
 * Validate tool arguments against the generated JSON Schema.
 */
export function validateToolArgs(
	toolName: string,
	schema: Record<string, unknown>,
	args: Record<string, unknown>,
): { ok: true } | { ok: false; message: string } {
	const key = cacheKey(toolName, schema);
	let validate = cache.get(key);
	if (!validate) {
		const compiled = ajv.compile(schema as object);
		cache.set(key, compiled);
		validate = compiled;
	}

	if (!validate(args)) {
		return {
			ok: false,
			message: `Invalid arguments for ${toolName}: ${formatErrors(validate.errors)}`,
		};
	}
	return { ok: true };
}

/** Clear compiled schema cache (tests). */
export function clearValidationCache(): void {
	cache.clear();
}
