# Platform research

What each platform permits, and what that means for Thrift Radar. In **V1, every platform is "manual only"**: nothing is collected automatically, and listing or seller URLs are never fetched.

**How this was researched:** from official developer documentation, checked in December 2026 where noted with a source, and otherwise from general knowledge. Platform policies change often. **Re-check the official docs before building any integration.** Thrift Radar will not use scraping, private/undocumented endpoints, shared logins or anything that bypasses authentication, whatever this table says.

## Summary

| Platform | V1 status | Permitted automation? | Notes |
|---|---|---|---|
| Instagram | Manual only | **Possible, with conditions** | Official API (Business Discovery, Hashtag Search) needs your own Professional account and a Meta app; hashtag search also needs App Review |
| Threads | Manual only | **Possible, with conditions** | Official keyword search and profile discovery, but other people's posts require App Review approval |
| Shopee | Manual only | Unclear | Open Platform is for managing your *own* shop; an affiliate API exists in some markets — unverified for this use |
| Facebook (Marketplace, Groups, Pages) | Manual only | No | No Marketplace browsing API; Groups API shut down April 2024 |
| Carousell | Manual only | No | No public listing API found |
| TikTok | Manual only | No | Research API is only for approved non-profit/academic research; Display API covers only your own account |
| Depop | Manual only | No | No public API for browsing; seller integrations only |
| Grailed | Manual only | No | No public API |
| Mercari Japan | Manual only | No | No public API for third parties |
| Yahoo! Auctions Japan | Manual only | No | Public auction web API discontinued (2018–2020) |
| Vinted | Manual only | No | No public API for browsing; business-seller integrations only |
| Website / Other | Manual only | Case by case | Only where a shop publishes an official feed (RSS/Atom, product feed) and its terms allow it |

The "Permitted automation?" column is what *Settings → Sources & integrations* shows as "Possible future integration — not implemented" vs "Not possible with a permitted API (as researched)".

## Details

### Instagram

- **Business Discovery** (Instagram API with Facebook Login) lets an Instagram **Professional** (Business/Creator) account read basic profile info and recent public media of *other Business/Creator* accounts by username. Personal accounts can't be read. Many small thrift sellers use Creator/Business accounts, so this could cover "monitor this seller".
- **Hashtag Search** returns recent/top public posts for a hashtag. It needs **App Review** for the *Instagram Public Content Access* feature plus `instagram_basic`. It is limited to **30 unique hashtags per 7 days** per account. Meta also notes that from February 2027, top-media results will come from a newer search algorithm.
- **Requirements for you:** an Instagram Professional account (switching a personal account to Creator is free), a Meta developer app, and access tokens stored locally. App Review may need a privacy policy, a screencast and business verification. That is a real hurdle for a personal tool.
- **Not allowed:** logging in as you and reading your feed, scraping profile pages, or using undocumented endpoints.
- **Verdict:** the best candidate for a first real integration (seller monitoring via Business Discovery). See [`ROADMAP.md`](ROADMAP.md).

Sources: [Instagram Platform overview](https://developers.facebook.com/documentation/instagram-platform/overview), [Hashtag Search](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-facebook-login/hashtag-search), [Instagram Public Content Access](https://developers.facebook.com/documentation/development/features-reference/instagram-public-content-access).

### Threads

- The official Threads API has **keyword search** (`threads_keyword_search`) and **profile discovery** (`threads_profile_discovery`, e.g. `/profile_posts?username=`).
- **Without App Review approval**, keyword search only covers your own posts, and profile discovery only returns test users' posts. With approval, public posts by others become available. Meta's April 2026 update added search by media type and author, and lowered the follower threshold for profile discovery.
- **Verdict:** possible, with App Review. Threads matters less for thrift selling than Instagram, so it's lower priority.

Sources: [Keyword search](https://developers.facebook.com/documentation/threads/keyword-search), [Threads profiles](https://developers.facebook.com/documentation/threads/threads-profiles), [What's new in the Threads API (Apr 2026)](https://developers.facebook.com/blog/post/2026/04/14/whats-new-in-the-threads-api/).

### Facebook (Marketplace, Groups, Pages)

- **Marketplace:** no public API for browsing or searching listings. Marketplace partner programs are for large commerce partners publishing *their own* inventory.
- **Groups:** the Groups API was deprecated with Graph API v19.0 and removed on **22 April 2024**. Third-party tools (Zapier, Make, etc.) dropped Group support at that point.
- **Pages:** *Page Public Content Access* exists but requires App Review and is aimed at analytics, so it doesn't fit buy-and-sell groups.
- **Verdict:** manual only. Copy the post link and caption into *Add listing*.

Sources: [Graph API v19.0 changelog](https://developers.facebook.com/docs/graph-api/changelog/version19.0/), [Zapier: Facebook Groups app removal](https://help.zapier.com/hc/en-us/articles/23970212345357-App-update-Facebook-Groups-app-removal).

### TikTok

- The **Research API** is only for approved non-profit / academic research (currently EU bodies, some Brazil institutions, and beta testers in a few countries). It needs a project application and ethics approval, so it's not for personal shopping tools.
- The **Display API / Login Kit** read only the logged-in user's own videos.
- **Verdict:** manual only.

Source: [TikTok Research Tools](https://developers.tiktok.com/products/research-api).

### Yahoo! Auctions Japan (ヤフオク!)

- Yahoo! JAPAN announced the end of its **Auction Web API** (search, item details, etc.) in February 2018. The remaining rating API ended in January 2020.
- **Verdict:** manual only. Proxy-buying services (Buyee, ZenMarket and others) are the usual way to browse and buy from the Philippines; any automation would depend on *their* official APIs, if they offer any.

Sources: [オークションWeb API提供終了（2018年2月22日）](https://developer.yahoo.co.jp/changelog/2018-02-20-auction160.html), [オークションWeb API提供終了（2020年1月）](https://developer.yahoo.co.jp/changelog/2019-10-10-auction161.html).

### Mercari Japan, Carousell, Depop, Grailed, Vinted

None of these, as far as researched, offers a public API that lets a third-party app browse or search other sellers' listings. Where APIs exist (e.g. integrations for business sellers), they manage the seller's *own* shop. Their terms generally prohibit automated scraping. Saved-search alerts inside each platform's own app or email remain the permitted way to get notified.

**Verdict:** manual only. *Not independently re-verified for this document; check before building.*

### Shopee

- **Shopee Open Platform** is for sellers/partners managing their own shops (orders, products, logistics).
- An **Affiliate** program API with product-offer search exists in some markets. Whether it is available in the Philippines and permits this use has **not been verified**.
- **Verdict:** unclear; listed as "possible future integration — not implemented" only because the affiliate route is worth checking.

### Website / Other

For independent shops: if a shop publishes an **official** feed (RSS/Atom, or a documented product feed) and its terms allow automated reading, a polite, rate-limited feed reader would be permitted. This is evaluated per site. No generic page scraping.

## Permitted alternatives worth considering (no platform API needed)

1. **Your own saved-search emails.** Grailed, Depop, Mercari, Yahoo! Auctions (via proxies) and others email alerts for saved searches or followed sellers. Reading *your own* mailbox (IMAP, with an app password stored locally) and importing those alerts as listings is permitted, because it's your data.
2. **User-initiated capture.** A browser bookmarklet or share-target that sends the page you are *currently viewing* (URL, title, caption you selected) to Thrift Radar. It's one page at a time, triggered by you, with no background crawling.
3. **Clipboard / bulk paste import.** Paste many links or captions at once, or import a CSV.

These are listed in [`ROADMAP.md`](ROADMAP.md).
