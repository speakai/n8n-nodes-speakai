import {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeProperties,
	INodeType,
	INodeTypeDescription,
	JsonObject,
	NodeApiError,
	NodeConnectionTypes,
} from 'n8n-workflow';

import { SOURCE, assertSpeakAiSuccess, normalizeBaseUrl } from '../shared/SpeakAiTransport';

/**
 * Version 1.1 moves the optional fields into "Additional Fields" collections. Version 1 keeps its
 * top-level optional fields so workflows saved with 0.1.x keep their folder, description, language,
 * template and media scope values.
 */
const V1 = { '@version': [1] };
const V1_1_AND_LATER = { '@version': [{ _cnd: { gte: 1.1 } }] };

const descriptionField: INodeProperties = {
	displayName: 'Description',
	name: 'description',
	type: 'string',
	default: '',
};

const folderIdField = (description: string): INodeProperties => ({
	displayName: 'Folder ID',
	name: 'folderId',
	type: 'string',
	default: '',
	description,
});

const sourceLanguageField: INodeProperties = {
	displayName: 'Source Language',
	name: 'sourceLanguage',
	type: 'string',
	default: '',
	description: 'Language code of the media, such as en-US. Leave empty to auto-detect.',
};

const assistantTemplateIdField: INodeProperties = {
	displayName: 'Assistant Template ID',
	name: 'assistantTemplateId',
	type: 'string',
	default: '',
	description: 'Assistant template to apply. Required when Assistant Type is Custom.',
};

const mediaIdsField: INodeProperties = {
	displayName: 'Media IDs',
	name: 'mediaIds',
	type: 'string',
	default: '',
	description:
		'Comma-separated list of media IDs to scope the prompt to. Leave empty to use the whole folder.',
};

const uploadFileOptionalFields = [
	descriptionField,
	folderIdField('Folder to place the media in'),
	sourceLanguageField,
];
const uploadTextOptionalFields = [
	descriptionField,
	folderIdField('Folder to place the text note in'),
];

/** Version 1 layout: optional fields sit at the top level. */
function legacyTopLevel(fields: INodeProperties[], operation: string): INodeProperties[] {
	return fields.map((field) => ({
		...field,
		displayOptions: { show: { operation: [operation], ...V1 } },
	}));
}

/** Version 1.1 layout: optional fields sit in one "Additional Fields" collection. */
function additionalFieldsCollection(fields: INodeProperties[], operation: string): INodeProperties {
	return {
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { operation: [operation], ...V1_1_AND_LATER } },
		options: fields,
	};
}

export class SpeakAi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Speak AI',
		name: 'speakAi',
		icon: { light: 'file:speakai.svg', dark: 'file:speakai.dark.svg' },
		group: ['transform'],
		version: [1, 1.1],
		defaultVersion: 1.1,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Upload media and text to Speak AI, run AI Chat, and look up media',
		defaults: {
			name: 'Speak AI',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'speakAiApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Find Media by ID',
						value: 'findMedia',
						action: 'Find media by ID',
						description: 'Look up a single processed audio or video item and its insights',
					},
					{
						name: 'Get Media Status',
						value: 'getMediaStatus',
						action: 'Get media status',
						description:
							'Check whether an uploaded media item or text note has finished processing',
					},
					{
						name: 'Run AI Chat',
						value: 'runMagicPrompt',
						action: 'Run ai chat',
						description: 'Ask a question against a folder or set of media',
					},
					{
						name: 'Upload File to Transcribe & Analyze',
						value: 'uploadFile',
						action: 'Upload a file to transcribe and analyze',
						description: 'Send an audio or video URL to Speak AI for transcription and analysis',
					},
					{
						name: 'Upload Text Note to Analyze',
						value: 'uploadText',
						action: 'Upload a text note to analyze',
						description: 'Send raw text to Speak AI for analysis',
					},
				],
				default: 'uploadFile',
			},

			// ─── Upload File ───
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operation: ['uploadFile'] } },
				description: 'Name for the uploaded media',
			},
			{
				displayName: 'File URL',
				name: 'url',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operation: ['uploadFile'] } },
				description:
					'Public http(s) URL of the audio or video file. Speak AI downloads it, so it must be reachable from the internet.',
			},
			{
				displayName: 'Media Type',
				name: 'mediaType',
				type: 'options',
				options: [
					{
						name: 'Audio',
						value: 'Audio',
					},
					{
						name: 'Video',
						value: 'Video',
					},
				],
				default: 'Audio',
				required: true,
				displayOptions: { show: { operation: ['uploadFile'] } },
				description: 'Whether the file is audio or video',
			},
			...legacyTopLevel(uploadFileOptionalFields, 'uploadFile'),
			additionalFieldsCollection(uploadFileOptionalFields, 'uploadFile'),

			// ─── Upload Text Note ───
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operation: ['uploadText'] } },
				description: 'Name for the text note',
			},
			{
				displayName: 'Text',
				name: 'rawText',
				type: 'string',
				typeOptions: {
					rows: 4,
				},
				default: '',
				required: true,
				displayOptions: { show: { operation: ['uploadText'] } },
				description: 'The raw text to analyze',
			},
			...legacyTopLevel(uploadTextOptionalFields, 'uploadText'),
			additionalFieldsCollection(uploadTextOptionalFields, 'uploadText'),

			// ─── Run AI Chat ───
			{
				displayName: 'Folder ID',
				name: 'folderId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operation: ['runMagicPrompt'] } },
				description: 'Folder to run the prompt against',
			},
			{
				displayName: 'Prompt',
				name: 'prompt',
				type: 'string',
				typeOptions: {
					rows: 3,
				},
				default: '',
				required: true,
				displayOptions: { show: { operation: ['runMagicPrompt'] } },
				description: 'The question or instruction to run',
			},
			{
				displayName: 'Assistant Type',
				name: 'assistantType',
				type: 'options',
				options: [
					{
						name: 'Custom',
						value: 'custom',
						description: 'Use one of your own assistant templates',
					},
					{
						name: 'General',
						value: 'general',
					},
					{
						name: 'Marketer',
						value: 'marketer',
					},
					{
						name: 'Recruiter',
						value: 'recruiter',
					},
					{
						name: 'Researcher',
						value: 'researcher',
					},
					{
						name: 'Sales',
						value: 'sales',
					},
				],
				default: 'general',
				required: true,
				displayOptions: { show: { operation: ['runMagicPrompt'] } },
				description: 'The assistant persona that answers the prompt',
			},
			...legacyTopLevel([assistantTemplateIdField, mediaIdsField], 'runMagicPrompt'),
			{
				...assistantTemplateIdField,
				required: true,
				displayOptions: {
					show: { operation: ['runMagicPrompt'], assistantType: ['custom'], ...V1_1_AND_LATER },
				},
			},
			additionalFieldsCollection([mediaIdsField], 'runMagicPrompt'),

			// ─── Find Media / Get Media Status ───
			{
				displayName: 'Media ID',
				name: 'mediaId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operation: ['findMedia', 'getMediaStatus'] } },
				description: 'The ID of the media item or text note',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const credentials = await this.getCredentials('speakAiApi');
		const baseUrl = normalizeBaseUrl(credentials.serverUrl);
		const usesAdditionalFields = this.getNode().typeVersion >= 1.1;

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				const additionalFields = usesAdditionalFields
					? (this.getNodeParameter('additionalFields', i, {}) as IDataObject)
					: {};
				const optional = (name: string): string =>
					usesAdditionalFields
						? ((additionalFields[name] as string | undefined) ?? '')
						: (this.getNodeParameter(name, i, '') as string);

				let method: IHttpRequestMethods = 'GET';
				let endpoint = '';
				let body: IDataObject | undefined;
				let qs: IDataObject | undefined;

				if (operation === 'uploadFile') {
					method = 'POST';
					endpoint = '/v1/media/upload';
					body = {
						name: this.getNodeParameter('name', i) as string,
						description: optional('description'),
						url: this.getNodeParameter('url', i) as string,
						createdAt: new Date().toISOString(),
						tags: [SOURCE],
						uploadType: SOURCE,
						folderId: optional('folderId'),
						mediaType: this.getNodeParameter('mediaType', i) as string,
						sourceLanguage: optional('sourceLanguage'),
						fields: [],
					};
				} else if (operation === 'uploadText') {
					const rawText = this.getNodeParameter('rawText', i) as string;
					method = 'POST';
					endpoint = '/v1/text/create';
					body = {
						name: this.getNodeParameter('name', i) as string,
						description: optional('description'),
						rawText,
						text: rawText,
						createdAt: new Date().toISOString(),
						folderId: optional('folderId'),
						tags: [SOURCE],
						uploadType: SOURCE,
						fields: [],
					};
				} else if (operation === 'runMagicPrompt') {
					const assistantType = this.getNodeParameter('assistantType', i) as string;
					// From 1.1 the template field only exists while Assistant Type is Custom.
					const hasTemplateField = !usesAdditionalFields || assistantType === 'custom';
					const assistantTemplateId = hasTemplateField
						? (this.getNodeParameter('assistantTemplateId', i, '') as string)
						: '';
					const mediaIds = optional('mediaIds')
						.split(',')
						.map((id) => id.trim())
						.filter((id) => id.length > 0);

					method = 'POST';
					endpoint = '/v1/prompt';
					body = {
						folderId: this.getNodeParameter('folderId', i) as string,
						prompt: this.getNodeParameter('prompt', i) as string,
						assistantType,
						mediaIds,
					};
					if (assistantTemplateId) {
						body.assistantTemplateId = assistantTemplateId;
					}
				} else if (operation === 'findMedia') {
					method = 'GET';
					endpoint = '/v1/apps/insights';
					qs = {
						mediaId: this.getNodeParameter('mediaId', i) as string,
						pageSize: 1,
					};
				} else if (operation === 'getMediaStatus') {
					const mediaId = this.getNodeParameter('mediaId', i) as string;
					method = 'GET';
					endpoint = `/v1/media/status/${encodeURIComponent(mediaId)}`;
				}

				const requestOptions: IHttpRequestOptions = {
					method,
					url: `${baseUrl}${endpoint}`,
					json: true,
				};
				if (qs) {
					requestOptions.qs = qs;
				}
				if (body) {
					requestOptions.body = body;
				}

				const response = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'speakAiApi',
					requestOptions,
				);

				assertSpeakAiSuccess(this.getNode(), response, i);

				if (operation === 'runMagicPrompt') {
					const data = (response as IDataObject)?.data as IDataObject | undefined;
					if (data?.state === 'failed') {
						throw new NodeApiError(this.getNode(), response as JsonObject, {
							message: (data.message as string) || 'AI Chat could not answer this prompt',
							description:
								'Check that the folder or media IDs exist and have finished processing, then run the node again.',
							itemIndex: i,
						});
					}
				}

				if (Array.isArray(response)) {
					for (const entry of response) {
						returnData.push({ json: entry as IDataObject, pairedItem: { item: i } });
					}
				} else {
					returnData.push({ json: response as IDataObject, pairedItem: { item: i } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				// Errors raised above already carry a message that says what to do; keep them as they are.
				throw error instanceof NodeApiError
					? error
					: new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
