import { IDataObject, INode, JsonObject, NodeApiError } from 'n8n-workflow';

export const SOURCE = 'n8n';

export function normalizeBaseUrl(serverUrl: unknown): string {
	const url = (serverUrl as string) || 'https://api.speakai.co';
	return url.replace(/\/+$/, '');
}

/**
 * Some Speak AI endpoints answer HTTP 200 with `{ status: 'failed', message }`, for example when the
 * account is out of credits or a record does not exist. Treat those as errors so the workflow does not
 * carry on with an item that only looks successful.
 */
export function assertSpeakAiSuccess(node: INode, response: unknown, itemIndex?: number): void {
	if (!response || typeof response !== 'object' || Array.isArray(response)) {
		return;
	}
	const body = response as IDataObject;
	if (body.status !== 'failed') {
		return;
	}
	const message =
		typeof body.message === 'string' && body.message
			? body.message
			: 'Speak AI rejected the request';
	throw new NodeApiError(node, body as JsonObject, {
		message,
		description:
			'Check the values you sent and your Speak AI account (credits, plan and access to the folder or media), then run the node again.',
		itemIndex,
	});
}
