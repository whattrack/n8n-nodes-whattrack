import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { ask, priceRows, saleRow } from './api';
import type { Card, Sale } from './api';
import { properties } from './properties';

const PAGE = 50;
const CARD_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function cardId(node: IExecuteFunctions, i: number): string {
	const typed = String(node.getNodeParameter('cardId', i)).trim();
	const id = typed.split(/[?#]/)[0].replace(/\/$/, '').split('/').pop() ?? '';
	if (!CARD_ID.test(id))
		throw new NodeOperationError(node.getNode(), `"${typed}" is not the ID of a card`, {
			itemIndex: i,
			description:
				'Card > Get Many gives you the ID, or take the address of the card on whattrack.io.',
		});
	return id.toLowerCase();
}

async function getCards(node: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const filters = node.getNodeParameter('filters', i, {}) as IDataObject;
	const query = {
		q: String(node.getNodeParameter('query', i, '')).trim(),
		set: filters.setCode,
		lang: filters.language,
		priced: filters.withPrice ? 1 : '',
		basis: filters.realSalesOnly ? 'uk_sales' : '',
	};
	if (!query.q && !query.set && !query.priced && !query.basis)
		throw new NodeOperationError(node.getNode(), 'Say which cards you want', {
			itemIndex: i,
			description: 'Fill in Search, or add a filter such as Set Code.',
		});
	const all = node.getNodeParameter('returnAll', i, false) as boolean;
	const most = all ? Infinity : (node.getNodeParameter('limit', i) as number);
	const simplify = node.getNodeParameter('simplify', i, true) as boolean;
	const rows: IDataObject[] = [];
	for (let got = 0; got < most; ) {
		const a = await ask(node, i, '/v2/cards', {
			...query,
			limit: Math.min(PAGE, most - got),
			offset: got,
		});
		const cards = a.cards as Card[];
		rows.push(...cards.flatMap((c) => (simplify ? priceRows(c, a.as_of as string) : [c])));
		got += cards.length;
		if (!cards.length || got >= (a.found as number)) break;
	}
	return rows;
}

async function getCard(node: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const onlySales = node.getNodeParameter('realSalesOnly', i, false) as boolean;
	const a = await ask(node, i, `/v2/cards/${cardId(node, i)}`, {
		basis: onlySales ? 'uk_sales' : '',
	});
	const card = a.card as Card;
	return node.getNodeParameter('simplify', i, true) ? priceRows(card, a.as_of as string) : [card];
}

async function getSales(node: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const one = node.getNodeParameter('of', i) === 'card';
	const a = await ask(node, i, one ? `/v2/cards/${cardId(node, i)}/sales` : '/v2/sales', {
		days: node.getNodeParameter('days', i),
		limit: node.getNodeParameter('limit', i),
	});
	const sales = a.sales as Sale[];
	return node.getNodeParameter('simplify', i, true) ? sales.map(saleRow) : sales;
}

async function getSets(node: IExecuteFunctions, i: number): Promise<IDataObject[]> {
	const a = await ask(node, i, '/v2/sets', { lang: node.getNodeParameter('language', i, '') });
	const sets = a.sets as IDataObject[];
	return node.getNodeParameter('returnAll', i, false)
		? sets
		: sets.slice(0, node.getNodeParameter('limit', i) as number);
}

export class WhatTrack implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'WhatTrack',
		name: 'whatTrack',
		icon: { light: 'file:../../icons/whattrack.svg', dark: 'file:../../icons/whattrack.svg' },
		group: ['input'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Get UK Pokémon card prices from live shows and other UK sales',
		defaults: { name: 'WhatTrack' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'whatTrackApi', required: true }],
		properties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const out: INodeExecutionData[] = [];
		for (let i = 0; i < this.getInputData().length; i++) {
			try {
				const what = `${this.getNodeParameter('resource', i)}:${this.getNodeParameter('operation', i)}`;
				const work = {
					'card:get': getCard,
					'card:getAll': getCards,
					'sale:getAll': getSales,
					'set:getAll': getSets,
				}[what];
				if (!work)
					throw new NodeOperationError(this.getNode(), `Unknown operation ${what}`, {
						itemIndex: i,
					});
				for (const json of await work(this, i)) out.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (!this.continueOnFail()) {
					// an error that is one already comes back as it is, with its words
					if (error instanceof NodeOperationError)
						throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
					throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
				}
				out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
			}
		}
		return [out];
	}
}
