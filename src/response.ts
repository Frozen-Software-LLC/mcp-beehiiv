export type BeehiivEnvelope = {
	status: number;
	ok: boolean;
	data: unknown;
	truncated?: boolean;
	originalChars?: number;
	note?: string;
};

function stringify(value: unknown, pretty: boolean): string {
	return pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value);
}

function shrinkDataArrays(value: unknown, maxItems: number): unknown {
	if (Array.isArray(value)) {
		if (value.length <= maxItems) {
			return value.map((item) => shrinkDataArrays(item, maxItems));
		}
		return {
			items: value
				.slice(0, maxItems)
				.map((item) => shrinkDataArrays(item, maxItems)),
			truncatedItemCount: value.length - maxItems,
			totalItems: value.length,
		};
	}
	if (value && typeof value === "object") {
		const out: Record<string, unknown> = {};
		for (const [key, child] of Object.entries(
			value as Record<string, unknown>,
		)) {
			out[key] = shrinkDataArrays(child, maxItems);
		}
		return out;
	}
	return value;
}

function fitToBudget(text: string, maxChars: number): string {
	if (text.length <= maxChars) return text;
	if (maxChars <= 64) return text.slice(0, maxChars);
	const marker = "…[truncated]";
	return `${text.slice(0, Math.max(0, maxChars - marker.length))}${marker}`;
}

/**
 * Keep MCP tool results within a character budget so list endpoints don't flood context.
 * Exported for tests.
 */
export function formatBoundedToolResult(
	response: { status: number; ok: boolean; data: unknown },
	maxChars: number,
): { content: Array<{ type: "text"; text: string }>; isError: boolean } {
	const base: BeehiivEnvelope = {
		status: response.status,
		ok: response.ok,
		data: response.data,
	};

	if (maxChars <= 0) {
		return {
			content: [{ type: "text", text: stringify(base, true) }],
			isError: !response.ok,
		};
	}

	let pretty = stringify(base, true);
	if (pretty.length <= maxChars) {
		return {
			content: [{ type: "text", text: pretty }],
			isError: !response.ok,
		};
	}

	const originalChars = pretty.length;
	let candidate: BeehiivEnvelope = {
		...base,
		data: shrinkDataArrays(response.data, 5),
		truncated: true,
		originalChars,
		note: "Response truncated for context size. Pass a smaller limit or request a specific id.",
	};
	pretty = stringify(candidate, true);
	if (pretty.length <= maxChars) {
		return {
			content: [{ type: "text", text: pretty }],
			isError: !response.ok,
		};
	}

	candidate = {
		...candidate,
		data: shrinkDataArrays(response.data, 1),
	};
	const compact = stringify(candidate, false);
	if (compact.length <= maxChars) {
		return {
			content: [{ type: "text", text: compact }],
			isError: !response.ok,
		};
	}

	// Final envelope is itself budgeted so the returned text never exceeds maxChars.
	const note =
		"Response hard-truncated for context size. Narrow the query (limit/page/id).";
	const prefix = stringify(
		{
			status: response.status,
			ok: response.ok,
			truncated: true,
			originalChars,
			note,
			preview: "",
		},
		true,
	);
	// Leave room for preview content inside the JSON string value.
	const overhead = prefix.length + 16;
	const previewBudget = Math.max(32, maxChars - overhead);
	const preview = fitToBudget(compact, previewBudget);
	const wrapped = {
		status: response.status,
		ok: response.ok,
		truncated: true,
		originalChars,
		note,
		preview,
	};
	return {
		content: [
			{ type: "text", text: fitToBudget(stringify(wrapped, true), maxChars) },
		],
		isError: !response.ok,
	};
}
