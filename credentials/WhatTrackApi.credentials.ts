import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class WhatTrackApi implements ICredentialType {
	name = 'whatTrackApi';

	displayName = 'WhatTrack API';

	icon: Icon = { light: 'file:../icons/whattrack.svg', dark: 'file:../icons/whattrack.svg' };

	documentationUrl =
		'https://github.com/whattrack/n8n-nodes-whattrack?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Your WhatTrack key. Get a free one at <a href="https://whattrack.io/api/signup/">whattrack.io</a>.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	// this request does not count against the plan
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.whattrack.io',
			url: '/v2/usage',
		},
	};
}
