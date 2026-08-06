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

/**
 * Validate tool arguments against the generated JSON Schema.
 * `confirm` is validated when present in the schema (DELETE tools).
 */
export function validateToolArgs(
	toolName: string,
	schema: Record<string, unknown>,
	args: Record<string, unknown>,
): { ok: true } | { ok: false; message: string } {
	let validate = cache.get(toolName);
	if (!validate) {
		const compiled = ajv.compile(schema as object);
		cache.set(toolName, compiled);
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
