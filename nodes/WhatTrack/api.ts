import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export interface Price extends IDataObject {
	finish: string;
	grader: string | null;
	grade: string | null;
	price: number;
	sales: number;
	low: number | null;
	high: number | null;
	basis: 'uk_sales' | 'estimate';
	last_sold: string | null;
}

export interface Card extends IDataObject {
	id: string;
	lang: string;
	name: string;
	name_local: string | null;
	number: string | null;
	variant: string | null;
	rarity: string | null;
	set: { code: string | null; name: string | null };
	prices: Price[];
}

export interface Sale extends IDataObject {
	card_id: string;
	finish: string;
	grader: string | null;
	grade: string | null;
	price: number;
	sold_at: string;
}

const pounds = (pence: number | null) => (pence === null ? null : pence / 100);

const graded = (x: { grader: string | null; grade: string | null }) =>
	x.grader ? `${x.grader} ${x.grade}` : null;

/** One row for each price, ready for a spreadsheet. A card without a price keeps one row. */
export function priceRows(card: Card, asOf: string): IDataObject[] {
	const about = {
		id: card.id,
		name: card.name,
		number: card.number,
		set: card.set.name,
		set_code: card.set.code,
		language: card.lang,
		variant: card.variant,
		rarity: card.rarity,
	};
	const rest = { prices_as_of: asOf, page: `https://whattrack.io/card/${card.id}` };
	if (!card.prices.length)
		return [{ ...about, price_gbp: null, price_from: 'no price yet', ...rest }];
	return card.prices.map((p) => ({
		...about,
		finish: p.finish,
		graded: graded(p),
		price_gbp: pounds(p.price),
		price_from: p.basis === 'uk_sales' ? 'UK sales' : 'estimate',
		sales: p.sales,
		lowest_gbp: pounds(p.low),
		highest_gbp: pounds(p.high),
		newest_sale: p.last_sold,
		...rest,
	}));
}

export function saleRow(sale: Sale): IDataObject {
	return {
		card_id: sale.card_id,
		sold: sale.sold_at,
		price_gbp: pounds(sale.price),
		finish: sale.finish,
		graded: graded(sale),
		page: `https://whattrack.io/card/${sale.card_id}`,
	};
}

function waitingTime(seconds: number): string {
	if (seconds < 120) return `${seconds} seconds`;
	const minutes = Math.round(seconds / 60);
	return minutes < 120 ? `${minutes} minutes` : `about ${Math.round(minutes / 60)} hours`;
}

/** What went wrong, in words, and what to do about it. */
function words(status: number, code: string, message: string, wait: number) {
	const plans = 'Plans with more: https://whattrack.io/api/#plans';
	if (code === 'day_limit')
		return {
			message: "Today's requests on this WhatTrack key are not enough for this",
			description: `New ones come ${wait ? `in ${waitingTime(wait)}` : 'at midnight UTC'}. ${plans}`,
		};
	if (status === 429)
		return {
			message: 'Too many WhatTrack requests in a short time',
			description: `Wait ${waitingTime(wait || 60)}. For long lists use a Loop Over Items node with a Wait node. ${plans}`,
		};
	if (status === 401)
		return {
			message: 'This WhatTrack key is not valid',
			description: 'Check the credential, or get a free key: https://whattrack.io/api/signup/',
		};
	if (status === 403) return { message, description: 'Plans: https://whattrack.io/api/#plans' };
	return {
		message,
		description: status === 404 ? 'Card > Get Many gives you the ID of a card.' : '',
	};
}

export async function ask(
	node: IExecuteFunctions,
	itemIndex: number,
	path: string,
	query: IDataObject = {},
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method: 'GET',
		url: `https://api.whattrack.io${path}`,
		qs: Object.fromEntries(
			Object.entries(query).filter(([, v]) => v !== '' && v !== undefined && v !== false),
		),
		json: true,
		timeout: 20_000,
		disableFollowRedirect: true, // the key must not travel to another address
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};
	let answer: IN8nHttpFullResponse;
	try {
		answer = (await node.helpers.httpRequestWithAuthentication.call(
			node,
			'whatTrackApi',
			options,
		)) as IN8nHttpFullResponse;
	} catch (error) {
		throw new NodeApiError(node.getNode(), error as JsonObject, {
			itemIndex,
			message: 'WhatTrack could not be reached',
		});
	}
	const body = answer.body as IDataObject;
	if (answer.statusCode === 200 && body && typeof body === 'object') return body;
	const fault = (body?.error ?? {}) as IDataObject;
	const said = String(fault.message ?? `WhatTrack answered with status ${answer.statusCode}`);
	const wait = Number(answer.headers['retry-after']) || 0;
	throw new NodeApiError(node.getNode(), fault as JsonObject, {
		itemIndex,
		httpCode: String(answer.statusCode),
		...words(answer.statusCode, String(fault.code ?? ''), said, wait),
	});
}
