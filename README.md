# n8n-nodes-whattrack

**UK Pokémon card prices in your n8n workflows, from live shows and other UK sales.**

We watch UK live shows all day long and record what the cards sell for, in pounds. With this [n8n](https://n8n.io/) community node your workflow looks a card up and carries on with the price: into a spreadsheet, a message, your stock list.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Example](#example) · [Good to know](#good-to-know)

## Installation

In n8n open **Settings > Community Nodes**, choose **Install** and enter `n8n-nodes-whattrack`. More in the [n8n guide](https://docs.n8n.io/integrations/community-nodes/installation/).

## Credentials

1. Get a free key at [whattrack.io/api/signup](https://whattrack.io/api/signup/). No payment card needed.
2. In n8n create a credential **WhatTrack API** and paste the key.

n8n tests the key when you save it. That costs none of your requests.

## Operations

| Resource | Operation | You get | Requests |
|---|---|---|---|
| Card | Get Many | Cards by name, number, set or language, with their prices | 1 for each 50 cards |
| Card | Get | One card with all its prices, ungraded and graded | 1 |
| Sale | Get Many | The newest single sales from UK live shows. Needs the [Business plan](https://whattrack.io/api/#plans) | 1 |
| Set | Get Many | Sets with their codes | 1 |

With **Simplify** on you get one row for each price, ready for a spreadsheet:

| name | number | set | finish | graded | price_gbp | price_from | sales | lowest_gbp | highest_gbp | newest_sale |
|---|---|---|---|---|---|---|---|---|---|---|
| Lapras | 131 | 30th Celebration | holo | | 3.18 | UK sales | 35 | 2.14 | 6 | 2026-12-29 |
| Lapras | 131 | 30th Celebration | holo | ACE 10 | 33.12 | UK sales | 6 | 25.05 | 35.89 | 2026-12-17 |

With it off you get the answer as the [API docs](https://whattrack.io/api/docs/) show it, in pence.

You can also give the node to an AI Agent in n8n as a tool.

## Example

[price-one-set.json](examples/price-one-set.json) lists the cards of one set that sold for £20 or more. In n8n choose **Import from File**, pick your credential, and press **Execute Workflow**.

## Good to know

- A free key has 100 requests a day, up to 10 a minute, and prices that are one day old. For a long list put the node into a **Loop Over Items** with a **Wait**. [More requests and current prices](https://whattrack.io/api/#plans)
- The free key is for personal use. Wherever you show the prices, add a “Prices by WhatTrack” link to [whattrack.io](https://whattrack.io). A workflow that helps you earn money needs the Business plan.
- `price_from` says whether a price comes from UK sales or is an estimate. **Real UK Sales Only** leaves the estimates out.
- Pokémon cards only, without pictures. Some cards have no price yet. Prices are a guide, not a valuation.
- Your key goes to the WhatTrack API only. The node sends what you ask for and nothing else.

## Compatibility

Built with n8n's own tool for community nodes, without any other packages.

## Resources

- [WhatTrack API docs](https://whattrack.io/api/docs/)
- [n8n community nodes](https://docs.n8n.io/integrations/#community-nodes)

## Licence

The code is under the [MIT licence](LICENSE). The prices are not part of it: they stay under the [API terms](https://whattrack.io/api/terms/).

Made by HiveCore Ltd, trading as WhatTrack. Questions: support@whattrack.io. WhatTrack is independent and not affiliated with, endorsed or sponsored by Nintendo or The Pokémon Company.
