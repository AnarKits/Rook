# Site rules for Rook: what each Path of Exile 2 site allows (read 9 Dec 2026)

## How to use this file

Before Rook reads from, copies from or links to a site, look it up here. Every fact was read on 9 Dec 2026 with a plain page fetch; a page that refused was left alone and is listed under "Could not read or find". **Says** is the page's wording; **Inferred** is my reading of it. Quotes are short and came through a page-reading tool, so check a quote in a browser before relying on its exact words in anything public. Nothing here is legal advice.

## Summary

| Site | Rook may | Rook may not | Conditions | Confidence | Read? |
|---|---|---|---|---|---|
| GGG developer docs and terms | Run as a separate program; read log, clipboard, screen once per manual key press; one game action per press | Timers or file-change triggers that send input; touch the game or its files; reverse-engineer undocumented addresses; earn money from GGG's property | Show the "isn't affiliated" notice; identifiable User-Agent on API calls | High | Yes (trade2 page: no) |
| GGG Currency Exchange feed | Inferred: read hourly currency history for PoE2; it is labelled "Public API" with no scope | Expect live prices (history only, never the current hour) | Rate-limit headers; User-Agent format assumes a registered app | Medium | Yes |
| GGG character and filter APIs | Nothing today: registration is closed | Use them without a registered app | OAuth | High | Yes |
| poe.ninja | Read its economy endpoints (currency, stackables, unique prices; PoE2 included) from Rook's own middleman | Call it from players' PCs; touch builds or profiles; replicate the site | About hourly; a User-Agent naming Rook and a contact; keep volume low | High for the API page (owner's paste), privacy page read from the owner's paste | Pasted by owner; API seen answering |
| poe2db.tw | Link; restate facts read by hand | Ship its text, tables or weights (CC BY-NC-SA 3.0) | None stated; no API | Medium | Partly |
| PoE2 wiki | Link; read by hand in a browser; restate facts with credit | Ship its text or tables (non-commercial licence); automated reading (blocked) | Credit when a fact is restated | Medium (licence from its own footer; Copyrights page unread) | Privacy page pasted by owner |
| Craft of Exile | Link | Use its data | No terms page; contact by email on About | Medium | Partly |
| Path of Building PoE2 | Ship code and data files with MIT notice and credit | Claim the game data as anyone's but GGG's | Keep notice | High | Yes |
| pobb.in | Fetch one build from `/:id/raw` or `/u/:username/:id/raw` | Other addresses | User-Agent naming Rook with contact info | High | Yes |
| poe2scout.com | Inferred: light use of its API | Sustained use without contact details | User-Agent with contact for sustained use | Medium | Partly |
| Exiled Exchange 2, Sidekick | Reuse code (both MIT) with notices | — | Keep copyright notice | High | Yes |
| PoE Overlay II | Take ideas | Take code (none published that I found) | — | Medium | Partly |
| Maxroll, Mobalytics, PoE Vault | Link; restate rules of thumb in Rook's words | Copy text, tables, images | Maxroll: permission needed to reproduce | Low to medium | Partly |
| FilterBlade, NeverSink | Point players to them | Write filters (Ryan's rule, not theirs) | NeverSink filter is MIT | Medium | Yes |
| Prohibited Library | Nothing: no terms found | Ship its weights | Ask Krakenbul | Low | Partly |
| GitHub | Publish a small daily file from Actions; serve it from the repository or Pages | Use Actions or raw files as a general download network | Soft limits below | High | Yes |

## 1. Grinding Gear Games

**Third-party policy** (https://www.pathofexile.com/developer/docs/index). Says:
- "Ordinarily we only allow the creation of applications that run completely separate from the game." Programs that run apart from the game are permitted but not encouraged: "We don't encourage players to download or run "tools" on their machine".
- "Macros must be invoked manually by the user"; not by "automated invocations such as but not limited to: timers, reacting to file changes" or reading the screen. "Each macro invocation must have one set function (it cannot cycle between actions)." "The resulting function may only perform one action that interacts with the game".
- "Reading from the screen or clipboard may only be performed once per manual key press." "You may only read this information as long as the user is aware of what you are doing with that data."
- Programs that interact with the game or its files: "This behaviour is strictly against our Terms of Use" and "will result in immediate account termination."
- "As a general rule, we cannot allow our Intellectual Property to be used to generate commercial revenue."
- Public apps should show: "This product isn't affiliated with or endorsed by Grinding Gear Games in any way."
- "It is against our Terms of Use (section 7i) to reverse-engineer endpoints outside of this documentation." "Requests for access to any other internal website APIs or in-game resources will be denied."
- Registration: "We are currently unable to process new applications."
- User-Agent "prefixed using the following format": `OAuth {$clientId}/{$version} (contact: {$contact})`. Rate limits "are dynamic and can change at any time"; "Exceeding these limits frequently will result in your application access being revoked."

Inferred: Rook's copy key and "nothing on a timer" match this text. The trade search Rook uses is not in the documentation, so the standing note in CLAUDE.md (tolerated, not permitted) holds. The page says nothing on voluntary donations.

**Authorization** (https://www.pathofexile.com/developer/docs/authorization). Says a desktop program is a "public client": it "Cannot use any `service:*` scopes", its tokens last 10 hours, and rate limits are shared among all public clients. Service scopes (public stashes `service:psapi`, `service:cxapi`) need a server-side "confidential client".

**API reference** (https://www.pathofexile.com/developer/docs/reference). Says: "NOTE: There are currently limited APIs that return PoE2 game information."
- Marked "(PoE1 only)": account stashes, public stashes, guild stashes, league accounts, PvP, event ladder.
- Accept realm `poe2`: item filters, leagues (ladder "top 1000 entries for PoE2"), account leagues, account characters (equipment, skills, jewels, passives), Currency Exchange.
- **Currency Exchange**: `GET https://web.poecdn.com/api/currency-exchange[/<realm>][/<id>]`, labelled "Public API", no scope listed. Returns "aggregate Currency Exchange trade history across all leagues grouped into hourly digests". "the responses from this endpoint are purely historical and that there isn't any way to get data from the current hour." "we may, at a later date, remove old history entries."

Tried (9 Dec 2026): Rook 0.42.0 made prices from this feed by dividing what traded against Exalted Orbs. It answered without sign-in, but the method went badly wrong where few trade a pair directly (a Regal Orb came out 17 times cheaper than poe.ninja's figure), so 0.43.0 uses poe.ninja instead. The feed remains a fallback source if a sounder method is written. Inferred: this is a documented, GGG-owned source of PoE2 currency ratios that seems to need no registered app. It could feed Rook's daily price file instead of, or beside, poe.ninja. Unsettled: the authorization page lists a `service:cxapi` scope, which sits oddly with "Public API"; and the User-Agent format presumes a client id Rook cannot get. Ask GGG before building.

**File formats** (https://www.pathofexile.com/developer/docs/game). Says the Build Planner is PoE2 only, reads `*.build` files "written in JSON format" from `Documents/My Games/Path of Exile 2/BuildPlanner`, and is "Designed for players to import builds from third-party sources." "Editing or creating builds within Path Of Exile 2 is currently not supported." Inferred: GGG expects other tools to make these files. Rook only reads the one the player picks; writing stays barred by Ryan's rule, not by GGG.

**Data exports** (https://www.pathofexile.com/developer/docs/data). Says: "We do not officially provide access to any in-game data outside of our supported APIs. The exception to this is the Passive trees", at github.com/grindinggear/poe2-skilltree-export. No licence stated on the page.

**Loot filters** (https://www.pathofexile.com/item-filter/about). Says filters are an official feature with a documented language, including "PoE2-only" items; it gives no folder and says nothing about tools. The API has `POST /item-filter` with realm `poe2` (needs a registered app). NeverSink's README gives the PoE2 folder as `%userprofile%\Documents\My Games\Path of Exile 2`. Inferred: writing a `.filter` file is officially supported for players; Ryan's "no loot-filter writing" is his own choice.

**Terms of Use** (https://www.pathofexile.com/legal/terms-of-use-and-privacy-policy; privacy part dated October 2024). Section 7 forbids, by number: (2) "Modify or adapt (including through third parties and third-party tools) the game client or its data"; (3) "Utilise any automated software or 'bots' in relation to your access or use of the Website, Materials or Services"; (5) "Connect to the Servers through any software other than the authorised game client software."; (6) "Use any data gathering and extraction tools or software to extract information from the Website"; (9) "Reverse engineer, de-compile or disassemble the Website, Materials or Services". Section 22: "you must comply with the Website API call limits set out in the API Policies". Note: the developer docs cite "section 7i" but the terms number 1 to 9; reverse engineering is item 9.

Inferred: read strictly, items 3 and 6 cover the trade search every overlay uses. This is the written basis for "tolerated, not permitted".

**Staff statements on overlays.** Not read first-hand. A search summary of forum threads says staff do not encourage tools, cannot promise a tool stays allowed, and declined to rule on named tools. The developer docs above are the only authoritative text found.

## 2. poe.ninja

The site refuses automated readers from here (https://poe.ninja/docs/api and /privacy: 403), so this section rests on **the full text of its API page, pasted by the owner on 9 Dec 2026**, and on what its API answered to a test job run from Rook's GitHub page the same day.

Says (pasted text of https://poe.ninja/docs/api):
- "The economy overview endpoints documented on this page are the supported public surface of the poe.ninja API. They cover economy pricing for Path of Exile 1 and Path of Exile 2."
- Not allowed: "The builds / profiles API, and every other non-economy endpoint (character, Path of Building, authentication), are internal ... not available for third-party use".
- "Desktop apps and other clients should proxy these requests through their own backend rather than calling the endpoints directly from end-user machines."
- "Responses are HTTP-cached (roughly 5 minutes, ETag-based)"; "PoE 2 roughly hourly"; "Send a descriptive User-Agent that identifies your app and a contact."; "Be reasonable with concurrency and volume"; "Don't use the API to directly replicate the site. Use it to build something new and exciting."
- "Clients that misbehave against these endpoints, or make excessive use of the economy endpoints, will be blocked." No stability promise: "breaking changes can happen ... without notice".
- Endpoints for PoE2: `/poe2/api/economy/leagues`; `/poe2/api/economy/exchange/current/overview?league=&type=` (Currency, Fragments, Abyss, UncutGems, LineageSupportGems, Essences, SoulCores, Idols, Runes, Ritual, Expedition, Delirium, Breach, Verisium); `/poe2/api/economy/stash/current/item/overview?league=&type=` (UniqueWeapons, UniqueArmours, UniqueAccessories, UniqueFlasks, UniqueCharms, UniqueJewels, UniqueSanctumRelics, UniqueTablets, PrecursorTablets).

Seen (test job on GitHub, 9 Dec 2026): all three endpoints answered 200 to a User-Agent naming Rook and his issues page. The exchange overview is `{core: {primary: "divine", rates: {exalted, chaos}, items}, lines: [{id, primaryValue, volumePrimaryValue, …}], items: [{id, name, category}]}`; about 590 named items across the fourteen categories. The unique-item overview for Standard was empty that day.

What Rook does with it (0.43.0): one job on Rook's GitHub page reads the exchange overviews hourly and republishes one file, league by league; players' copies read only that file. Not yet used: unique-item prices.

Privacy page (https://poe.ninja/privacy, pasted by the owner on 9 Dec 2026; "updated September 21st, 2026"): it is about visitors to the website, not about tools. It says the site is ad-supported through Ezoic, which may collect a visitor's IP address, device and browser details and location for advertising, and that such data has been shared or sold to advertising partners. It says nothing about the API or about tools. What it means for Rook: because players' copies never contact poe.ninja (only Rook's job on GitHub does), none of a player's data reaches poe.ninja or its advertising partners through Rook. That is a second reason, besides poe.ninja's own request, to keep the middleman. Contact given on the page: support@poe.ninja (for a courtesy note once Rook has an address of his own).

## 3. poe2db.tw

Says (https://poe2db.tw/us/General_disclaimer): "Wikis Content is available under CC BY-NC-SA 3.0 unless otherwise noted."; "Copyright © 2014-2026 PoE2DB"; many articles reused from the PoE wiki under the same licence. No API, no wording for tools, no contact beyond a Reddit profile (/u/chuanhsing). `robots.txt` bars only `/*/marked` and `/*/markdown_history`. Its weights page (https://poe2db.tw/us/weightings): "Weight information cannot be obtained from game file."; compiled by Krakenbul with recombinators; other bases "obtained from parsing trade-site listings."

Inferred: non-commercial share-alike cannot be mixed into GPL-3.0, so link and restate by hand only. A permissive robots file is not permission to copy.

Privacy page (pasted by the owner on 9 Dec 2026; "Last updated: (2020/9/1)", written for poedb.tw): about visitors only (log data such as IP address and pages visited, Google Analytics, cookies). Nothing about tools, an API or automated reading. Its last line repeats the licence: "Wikis Content is available under CC BY-NC-SA 3.0 unless otherwise noted." So the page changes nothing, and confirms the licence at first hand: Rook may link to poe2db and a person may read it and restate a fact in their own words, with credit; its text and tables may not be shipped inside Rook (GPL lets anyone sell a copy, which "non-commercial" forbids, and "share-alike" would require Rook's data to take poe2db's licence). To do more, the only route is to ask its owner (Reddit: /u/chuanhsing).

## 4. PoE2 wiki

Could not read: poe2wiki.net and poewiki.net copyright pages both returned an "Access Denied" page from the Anubis bot filter. Licence (CC BY-NC-SA 3.0, from the earlier research and poe2db's statement that it reuses wiki content under it) is second-hand. API and bot policy: unknown.

Privacy page (https://www.poe2wiki.net/wiki/Path_of_Exile_2_Wiki:Privacy_policy, pasted by the owner on 9 Dec 2026; last edited 20 January 2025): about visitors and editors only ("We only run with essential cookies!"; an email address is needed for an account; "do not sell or rent your personal data"). Nothing about tools, an API, bots or automated reading. Its footer gives the licence at first hand: "Content is available under Creative Commons Attribution-NonCommercial 3.0 Unported unless otherwise noted." The words say Attribution-NonCommercial, but the link behind them goes to the Attribution-NonCommercial-**ShareAlike** 3.0 licence (creativecommons.org/licenses/by-nc-sa/3.0), so the two disagree; Rook treats it as the stricter of the two. Either way it is non-commercial, which GPL-3.0 cannot carry: link, read by hand, restate a fact in Rook's own words with credit; never ship its text or tables, and never read it by program (its bot filter refuses that). The Copyrights page itself is still unread. Contact: the wiki's Discord (linked from its sidebar).

## 5. Craft of Exile

Says (https://www.craftofexile.com/about): credits "Krakenbul and the Prohibited Library Discord for Path of Exile 2 weighting data.", "SnowsMe for the pathofexile-dat viewer and data extractor." and poe.ninja. "For any comments, suggestions and bug reports please send an e-mail." (address hidden from the fetch). No terms of use, no licence, no reuse statement; the privacy page covers personal data only. The "no API endpoints" line quoted in the earlier research was not on the pages fetched today.

Inferred: no licence means all rights reserved. Ryan's decision stands.

## 6. Path of Building for PoE2

Says: README, "Licence": MIT; "For 3rd-party licences, see LICENSE." `LICENSE.md` opens "Copyright (c) 2016 David Gowor" (MIT) and lists bundled libraries; it has no section on game data. Data files carry "-- Item data (c) Grinding Gear Games" (`src/Data/ModItem.lua`).

Inferred: MIT covers Path of Building's work and file layout; the game data inside stays GGG's. Rook's current credit is right. Note one bundled file, `base64.lua`, is under the GNU Library GPL: fine for GPL-3.0, relevant only if Rook bundles the engine.

## 7. pobb.in

Says (README of its source, https://github.com/Dav1dde/pasteofexile, "Public API"): "For third-party integrations there are currently two public URLs to retrieve a build:" `/:id/raw` and `/u/:username/:id/raw`. "Please always include a `User-Agent` which identifies your application and includes contact info", example `app-name/version hosted.domain (contact: foo@bar, discord#0000)`. No rate limit stated. Site code is AGPL-3.0.

This settles the earlier open point: the note in Rook's code is now traced to its source, and matches.

## 8. poe2scout.com

Says (https://github.com/poe2scout/poe2scout): "Please include a `User-Agent` with contact information if you are making sustained use of the API." Code is MIT. No terms page, rate limit or credit rule found. The API docs page (Swagger) needs JavaScript and showed only a title.

Inferred: usable in principle, but it is not on Ryan's list of sites contacted; a new site needs his say.

## 9. Other overlays

- **Exiled Exchange 2**: MIT, "Copyright (c) 2020 Alexander Drozdov" (inherited from Awakened PoE Trade). Acknowledges RePoE, poeprices.info, poe.ninja.
- **Sidekick**: MIT. Thanks "Path of Exile Trade, poe2scout.com, poe.ninja, poeprices.info, poewiki.net, poedb.tw". Carries GGG's non-affiliation notice.
- **PoE Overlay II** (https://www.poeoverlay.com/faq): distributed through Overwolf and as a standalone; "free to use and supported by optional, lightweight ads", with paid plans. Says it "follows Grinding Gear Games' official third-party tool policy". "Currency Exchange prices and trade results come from the official Path of Exile trade market." No source code or licence found. Inferred: closed source; and an ad-and-subscription overlay operating openly shows how GGG applies its "commercial revenue" line in practice.

## 10. Guide sites

- **Maxroll**: footer says "© 2026 Maxroll a registered trademark of IGN Entertainment, Inc. All rights reserved."; a search result adds that nothing may be reproduced without the owner's permission. Its terms link now goes to ziffdavis.com/terms-of-use, which could not be fetched.
- **Mobalytics**: terms returned 403.
- **PoE Vault** (https://www.poe-vault.com/terms-and-conditions): covers PoE2; terms have no scraping or reuse clause. Inferred: silence is not permission.

## 11. FilterBlade and NeverSink

NeverSink's PoE2 filter repository is MIT; "The filter itself will always be free, including updates."; it "is NOT a hack/mod" and is "written using the official POE filter domain language."; it can be followed on pathofexile.com. FilterBlade: "fan-made and not affiliated"; exports by download or "one-time upload to your PoE account"; no terms, licence or API on the page.

## 12. The Prohibited Library

The data lives in a Discord server (channel #poe2-recombinator-chat, per poe2db) and Google Sheets. One sheet found, a "Recombinator" odds calculator, says only "tag Krakenbul on discord if something is wrong with the calc". No licence or reuse terms anywhere. Inferred: all rights reserved until Krakenbul says otherwise; and these are estimates, which Rook's "never odds" rule excludes anyway.

## 13. GitHub

Says: Actions must not be used for "any other activity unrelated to the production, testing, deployment, or publication of the software project", and "don't use Actions as a content delivery network or as part of a serverless application". Acceptable use bars "excessive automated bulk activity". Scheduled jobs: shortest interval 5 minutes, may be delayed, and "In a public repository, scheduled workflows are automatically disabled when no repository activity has occurred in 60 days." Pages: 1 GB site, "*soft* bandwidth limit of 100 GB per month". Unauthenticated API: "60 requests per hour". Nothing found on raw.githubusercontent.com limits.

Inferred: one small price file a day, published as part of Rook's own project and read once per start, is well inside these. GitHub Pages is the safer place to serve it than raw file addresses. The 60-day switch-off needs a reminder.

## Could not read or find

| Page | Result |
|---|---|
| https://www.pathofexile.com/trade2 | 403 |
| https://poe.ninja/docs/api | 403 |
| https://poe.ninja/privacy | 403 here; pasted by the owner, see section 2 |
| https://www.poe2wiki.net/wiki/Path_of_Exile_2_Wiki:Copyrights | Access Denied (Anubis) |
| https://www.poewiki.net/wiki/Path_of_Exile_Wiki:Copyrights | Access Denied (Anubis) |
| https://poe2db.tw/us/Privacy | 404 here; pasted by the owner, see section 3 |
| https://api.poe2scout.com/swagger | Needs JavaScript; `/openapi.json` 404 |
| https://www.craftofexile.com/weightings?game=poe2 | Not re-fetched; owner's paste stands |
| https://maxroll.gg/terms-of-service, https://maxroll.gg/terms | 404 |
| https://www.ziffdavis.com/terms-of-use (Maxroll's terms) | Fetch refused |
| https://mobalytics.gg/terms/ | 403 |
| GGG staff forum posts on overlays | Search summary only |
| PoE Overlay II source or licence | Not found |
| Prohibited Library terms | Not found (Discord not readable) |
| GitHub's limits on raw.githubusercontent.com | Not found |

## Open questions worth asking the site owners

1. **GGG**: may an unregistered desktop tool read the "Public API" Currency Exchange feed, and with what User-Agent? Does `service:cxapi` apply to it? When will registration reopen?
2. **poe.ninja**: nothing needed for prices (its page is explicit). Worth a courtesy note once Rook has a contact address.
3. **poe2scout**: rate limit and credit wording, if Ryan ever wants a second price source.
4. **Krakenbul**: may the weight sheets be reused, and under what credit? (Only if Rook's "never odds" rule changes.)
5. **poe2db (chuanhsing)**: does CC BY-NC-SA cover the data tables, and would a free GPL tool count as non-commercial use he accepts?
6. **Wiki admins**: is there an approved way for a tool to read the Cargo tables?
