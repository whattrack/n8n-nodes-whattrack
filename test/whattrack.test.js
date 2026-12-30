// Runs without a key and without the internet: a stand-in plays n8n and the API.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { WhatTrack } = require('../dist/nodes/WhatTrack/WhatTrack.node.js');
const { WhatTrackApi } = require('../dist/credentials/WhatTrackApi.credentials.js');

const ID = '6ce854bd-fa47-48fa-a9f5-87ac46acc797';
// a real answer of the API, 30 December 2026
const LAPRAS = { id: ID, game: 'pokemon', lang: 'en', name: 'Lapras', name_local: null, number: '131', set: { code: '30C', name: '30th Celebration', released: '2026-09-16', total: 128 }, variant: null, rarity: 'Illustration Rare', prices: [
	{ finish: 'holo', grader: null, grade: null, price: 318, sales: 35, days: 30, low: 214, high: 600, basis: 'uk_sales', last_sold: '2026-12-29' },
	{ finish: 'holo', grader: 'ACE', grade: '10', price: 3312, sales: 6, days: 90, low: 2505, high: 3589, basis: 'uk_sales', last_sold: '2026-12-17' }] };
const HEAD = { currency: 'GBP', as_of: '2026-12-29T15:00:06Z', plan: 'free' };
const ok = (body) => ({ statusCode: 200, headers: {}, body: { ...HEAD, ...body } });
const fault = (statusCode, code, headers = {}) => ({ statusCode, headers, body: { error: { code, message: 'Words.' } } });

async function run(items, answers, carryOn = false) {
	const asked = [];
	const node = { id: '1', name: 'WhatTrack', type: 'whatTrack', typeVersion: 1, position: [0, 0], parameters: {} };
	const n8n = {
		getInputData: () => items.map((json) => ({ json })),
		getNode: () => node,
		continueOnFail: () => carryOn,
		getNodeParameter: (name, i, other) => items[i][name] ?? other,
		helpers: {
			async httpRequestWithAuthentication(credential, options) {
				assert.equal(credential, 'whatTrackApi');
				assert.equal(options.disableFollowRedirect, true);
				asked.push({ path: options.url.replace('https://api.whattrack.io', ''), qs: options.qs });
				const a = answers.shift();
				if (a instanceof Error) throw a;
				return a;
			},
		},
	};
	const [out] = await new WhatTrack().execute.call(n8n);
	return { out: out.map((x) => x.json), from: out.map((x) => x.pairedItem.item), asked };
}
const many = (more) => ({ resource: 'card', operation: 'getAll', limit: 50, ...more });
const one = { resource: 'card', operation: 'get', cardId: ID };

test('one row for each price, in pounds', async () => {
	const { out, asked } = await run([many({ query: ' lapras 131 ', filters: { language: 'en', setCode: '30C' } })], [ok({ found: 1, cards: [LAPRAS] })]);
	assert.deepEqual(asked, [{ path: '/v2/cards', qs: { q: 'lapras 131', set: '30C', lang: 'en', limit: 50, offset: 0 } }]);
	assert.equal(out.length, 2);
	assert.deepEqual([out[0].price_gbp, out[0].price_from, out[0].sales, out[0].graded, out[0].lowest_gbp], [3.18, 'UK sales', 35, null, 2.14]);
	assert.deepEqual([out[1].price_gbp, out[1].graded, out[1].page], [33.12, 'ACE 10', `https://whattrack.io/card/${ID}`]);
});

test('an estimate is called one, and a card without a price keeps its row', async () => {
	const estimate = { ...LAPRAS.prices[0], sales: 0, low: null, high: null, basis: 'estimate', last_sold: null };
	const { out } = await run([many({ query: 'x' })], [ok({ found: 2, cards: [{ ...LAPRAS, prices: [estimate] }, { ...LAPRAS, prices: [] }] })]);
	assert.deepEqual(out.map((x) => [x.price_gbp, x.price_from]), [[3.18, 'estimate'], [null, 'no price yet']]);
});

test('Return All asks page after page, Limit stops earlier', async () => {
	const page = (n) => ok({ found: 70, cards: Array(n).fill({ ...LAPRAS, prices: [] }) });
	const all = await run([many({ filters: { setCode: '30C', withPrice: true }, returnAll: true })], [page(50), page(20)]);
	assert.deepEqual([all.out.length, all.asked.map((x) => x.qs.offset), all.asked[0].qs.priced], [70, [0, 50], 1]);
	const some = await run([many({ query: 'x', limit: 60 })], [page(50), page(10)]);
	assert.deepEqual([some.out.length, some.asked.map((x) => x.qs.limit)], [60, [50, 10]]);
});

test('Get takes an ID or an address, and gives the raw answer if you like', async () => {
	const address = `https://whattrack.io/card/${ID}`;
	const { out, asked } = await run([one, { ...one, cardId: address, realSalesOnly: true, simplify: false }], [ok({ card: LAPRAS }), ok({ card: LAPRAS })]);
	assert.deepEqual(asked, [{ path: `/v2/cards/${ID}`, qs: {} }, { path: `/v2/cards/${ID}`, qs: { basis: 'uk_sales' } }]);
	assert.deepEqual(out[2], LAPRAS);
});

test('sales and sets', async () => {
	const sale = { card_id: ID, finish: 'holo', grader: null, grade: null, price: 318, sold_at: '2026-12-29', place: 'live_show' };
	const s = await run([{ resource: 'sale', operation: 'getAll', of: 'card', cardId: ID, days: 7, limit: 5 }], [ok({ sales: [sale] })]);
	assert.deepEqual([s.asked[0], s.out[0].price_gbp, s.out[0].sold], [{ path: `/v2/cards/${ID}/sales`, qs: { days: 7, limit: 5 } }, 3.18, '2026-12-29']);
	const sets = await run([{ resource: 'set', operation: 'getAll', limit: 1, language: 'en' }], [ok({ sets: [{ code: 'A' }, { code: 'B' }] })]);
	assert.deepEqual([sets.out, sets.asked[0].qs], [[{ code: 'A' }], { lang: 'en' }]);
});

test('errors say what to do', async () => {
	const says = async (answer, message, description) => assert.rejects(run([one], [answer]), (e) => {
		assert.match(e.message, message);
		assert.match(e.description ?? '', description);
		return true;
	});
	await says(fault(429, 'day_limit', { 'retry-after': '7200' }), /Today's requests/, /about 2 hours/);
	await says(fault(429, 'minute_limit', { 'retry-after': '23' }), /Too many/, /Wait 23 seconds/);
	await says(fault(401, 'wrong_key'), /key is not valid/, /signup/);
	await says(fault(403, 'plan'), /Words/, /#plans/);
	await says(fault(404, 'no_card'), /Words/, /Get Many/);
	await says(new Error('getaddrinfo'), /could not be reached/, /./);
	await assert.rejects(run([{ ...one, cardId: '../usage' }], []), /is not the ID of a card/);
	await assert.rejects(run([many({ filters: {} })], []), /Say which cards/);
});

test('Continue On Fail keeps the other items', async () => {
	const { out, from } = await run([{ ...one, cardId: 'nonsense' }, one], [ok({ card: LAPRAS })], true);
	assert.match(out[0].error, /is not the ID/);
	assert.deepEqual(from, [0, 1, 1]);
});

test('the key is a password field, and testing it costs nothing', () => {
	const c = new WhatTrackApi();
	assert.equal(c.properties[0].typeOptions.password, true);
	assert.equal(c.test.request.url, '/v2/usage');
});
