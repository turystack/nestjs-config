const STREAM_PATTERN = /^STREAM_[A-Z][A-Z0-9_]*$/

/** Whether `name` is a `STREAM_<TABLE>` variable. */
export function isStreamEnvName(name: string): boolean {
	return STREAM_PATTERN.test(name)
}

/**
 * The SSM key holding one DynamoDB table's stream ARN, read by the workers
 * stack: `order` → `STREAM_ORDER`, `order_item` / `order-item` / `orderItem`
 * → `STREAM_ORDER_ITEM`.
 */
export function streamEnvName(table: string): string {
	const snake = table
		.replace(/([a-z0-9])([A-Z])/g, '$1_$2')
		.replaceAll('-', '_')
		.toUpperCase()
	return `STREAM_${snake}`
}
