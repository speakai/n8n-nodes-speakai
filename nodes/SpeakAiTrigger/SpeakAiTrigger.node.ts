import {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
	JsonObject,
	NodeApiError,
	NodeConnectionTypes,
} from 'n8n-workflow';

import { SOURCE, assertSpeakAiSuccess, normalizeBaseUrl } from '../shared/SpeakAiTransport';

const EVENT_TO_WEBHOOK_EVENTS: Record<string, string[]> = {
	transcript: ['media.analyzed', 'media.reanalyzed'],
	captions: ['media.analyzed', 'media.reanalyzed'],
	sentiment: ['media.analyzed', 'media.reanalyzed'],
	magicPrompt: ['chat.status'],
	recording: ['embed_recorder.recording_received'],
	textAnalyzed: ['text.analyzed'],
};

function firstOfArray(value: unknown): IDataObject | undefined {
	if (Array.isArray(value) && value.length > 0) {
		return value[0] as IDataObject;
	}
	return undefined;
}

export class SpeakAiTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Speak AI Trigger',
		name: 'speakAiTrigger',
		icon: { light: 'file:speakai.svg', dark: 'file:speakai.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description:
			'Starts a workflow when Speak AI produces new insights, captions, AI Chat responses, recordings, or analyzed text notes',
		defaults: {
			name: 'Speak AI Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'speakAiApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'New AI Chat Response',
						value: 'magicPrompt',
						description: 'Fires when an AI Chat finishes, hydrated with the matching response',
					},
					{
						name: 'New Automated Transcription',
						value: 'transcript',
						description: 'Fires when a media item is analyzed or reanalyzed, hydrated with its transcript',
					},
					{
						name: 'New Captions (SRT/VTT)',
						value: 'captions',
						description: 'Fires when a media item is analyzed or reanalyzed, hydrated with its caption file',
					},
					{
						name: 'New Recording Captured',
						value: 'recording',
						description: 'Fires when an embed recorder captures a new recording',
					},
					{
						name: 'New Sentiment Analysis',
						value: 'sentiment',
						description: 'Fires when a media item is analyzed or reanalyzed, hydrated with its sentiment',
					},
					{
						name: 'New Text Note Analyzed',
						value: 'textAnalyzed',
						description: 'Fires when a text note finishes analysis, hydrated with its text and insights',
					},
				],
				default: 'transcript',
			},
			{
				displayName: 'Caption Format',
				name: 'fileType',
				type: 'options',
				options: [
					{
						name: 'SRT',
						value: 'srt',
					},
					{
						name: 'VTT',
						value: 'vtt',
					},
				],
				default: 'srt',
				required: true,
				displayOptions: {
					show: {
						event: ['captions'],
					},
				},
				description: 'The caption file format to hydrate',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				const webhookId = webhookData.webhookId;
				if (typeof webhookId !== 'string' || webhookId.length === 0) {
					return false;
				}

				// The webhook may have been deleted in Speak AI since it was registered. Speak AI answers a
				// missing webhook with { status: 'failed' }, so register a new one in that case.
				const credentials = await this.getCredentials('speakAiApi');
				const baseUrl = normalizeBaseUrl(credentials.serverUrl);
				const response = (await this.helpers.httpRequestWithAuthentication.call(this, 'speakAiApi', {
					method: 'GET',
					url: `${baseUrl}/v1/webhook/${encodeURIComponent(webhookId)}`,
					qs: { pageSize: 1 },
					json: true,
				})) as IDataObject;
				if (response?.status === 'failed') {
					delete webhookData.webhookId;
					return false;
				}
				return true;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default');
				const event = this.getNodeParameter('event') as string;
				const events = EVENT_TO_WEBHOOK_EVENTS[event] ?? [];

				const credentials = await this.getCredentials('speakAiApi');
				const baseUrl = normalizeBaseUrl(credentials.serverUrl);

				const response = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'speakAiApi',
					{
						method: 'POST',
						url: `${baseUrl}/v1/webhook`,
						body: {
							source: SOURCE,
							callbackUrl: webhookUrl,
							events,
							description: `n8n: ${event}`,
						},
						json: true,
					},
				);

				assertSpeakAiSuccess(this.getNode(), response);

				const webhookId = (response as IDataObject)?.data
					? ((response as IDataObject).data as IDataObject).webhookId
					: undefined;

				if (!webhookId) {
					throw new NodeApiError(this.getNode(), (response ?? {}) as JsonObject, {
						message: 'Speak AI did not return a webhook ID',
						description:
							'Check that the API key belongs to a member who can manage API keys and webhooks, then activate the workflow again.',
					});
				}

				const webhookData = this.getWorkflowStaticData('node');
				webhookData.webhookId = webhookId;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const webhookData = this.getWorkflowStaticData('node');
				const webhookId = webhookData.webhookId as string | undefined;

				if (!webhookId) {
					return true;
				}

				const credentials = await this.getCredentials('speakAiApi');
				const baseUrl = normalizeBaseUrl(credentials.serverUrl);

				try {
					// A webhook that is already gone answers { status: 'failed' } with HTTP 200; that still
					// counts as removed, so only transport and auth errors land in the catch below.
					await this.helpers.httpRequestWithAuthentication.call(this, 'speakAiApi', {
						method: 'DELETE',
						url: `${baseUrl}/v1/webhook/${encodeURIComponent(webhookId)}`,
						json: true,
					});
				} catch (error) {
					this.logger.warn(
						`Speak AI Trigger: could not delete webhook ${webhookId}. Delete it from your Speak AI webhooks if it keeps firing.`,
						{ error: (error as Error).message },
					);
					return false;
				}

				delete webhookData.webhookId;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const bodyData = this.getBodyData();
		const query = this.getQueryData() as IDataObject;
		const event = this.getNodeParameter('event') as string;

		const credentials = await this.getCredentials('speakAiApi');
		const baseUrl = normalizeBaseUrl(credentials.serverUrl);

		const mediaId = (bodyData.mediaId ?? query.mediaId) as string | undefined;

		const doGet = async (path: string, qs: IDataObject): Promise<unknown> => {
			return this.helpers.httpRequestWithAuthentication.call(this, 'speakAiApi', {
				method: 'GET',
				url: `${baseUrl}${path}`,
				qs,
				json: true,
			});
		};

		let hydrated: IDataObject | undefined;

		if (event === 'transcript' && mediaId) {
			const result = await doGet('/v1/apps/insights', {
				insightType: 'transcript',
				mediaId,
				pageSize: 1,
			});
			hydrated = firstOfArray(result);
		} else if (event === 'sentiment' && mediaId) {
			const result = await doGet('/v1/apps/insights', {
				insightType: 'sentiment',
				mediaId,
				pageSize: 1,
			});
			hydrated = firstOfArray(result);
		} else if (event === 'captions' && mediaId) {
			const fileType = (this.getNodeParameter('fileType', 'srt') as string).toLowerCase();
			const result = await doGet('/v1/apps/export', {
				mediaId,
				fileType,
			});
			hydrated = firstOfArray(result);
		} else if (event === 'textAnalyzed' && mediaId) {
			const result = (await doGet(`/v1/text/insight/${encodeURIComponent(mediaId)}`, {})) as IDataObject;
			hydrated = result?.status === 'success' ? (result.data as IDataObject) : undefined;
		} else if (event === 'recording' && mediaId) {
			const result = await doGet('/v1/apps/insights', {
				uploadType: 'recorder',
				mediaId,
			});
			hydrated = firstOfArray(result);
		} else if (event === 'magicPrompt') {
			const result = (await doGet('/v1/apps/prompts/history', { pageSize: 25 })) as IDataObject;
			const history = ((result?.data as IDataObject)?.history as IDataObject[]) ?? [];
			hydrated = history.find(
				(entry) =>
					(bodyData.messageId && entry.messageId === bodyData.messageId) ||
					(bodyData.promptId && entry.promptId === bodyData.promptId),
			);

			if (!hydrated) {
				hydrated = {
					promptId: bodyData.promptId,
					messageId: bodyData.messageId,
					prompt: bodyData.prompt,
					answer: bodyData.answer,
					mediaIds: bodyData.mediaIds,
					folderId: bodyData.folderId,
					state: bodyData.state,
				};
			}
		}

		if (!hydrated) {
			hydrated = { ...bodyData };
		}

		hydrated.id = bodyData.deliveryId ?? mediaId ?? bodyData.messageId;

		return {
			workflowData: [this.helpers.returnJsonArray([hydrated])],
		};
	}
}
