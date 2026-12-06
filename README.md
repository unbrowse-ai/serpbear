> [!NOTE]
> Check out the new Open-source Backup management app, [Pluton](https://github.com/plutonhq/pluton) by the same author.

---

![SerpBear](https://i.imgur.com/0S2zIH3.png)

# SerpBear

> Fork of [towfiqi/serpbear](https://github.com/towfiqi/serpbear) (MIT). Not affiliated with or endorsed by the original authors. All legacy paid scrapers and proxy scraping have been removed — this fork uses a local [Unbrowse](https://unbrowse.ai) node exclusively.

![Codacy Badge](https://app.codacy.com/project/badge/Grade/7e7a0030c3f84c6fb56a3ce6273fbc1d) ![GitHub](https://img.shields.io/github/license/towfiqi/serpbear) ![GitHub package.json version](https://img.shields.io/github/package-json/v/towfiqi/serpbear) ![Docker Pulls](https://img.shields.io/docker/pulls/towfiqi/serpbear) [![StandWithPalestine](https://raw.githubusercontent.com/Safouene1/support-palestine-banner/master/StandWithPalestine.svg)](https://www.youtube.com/watch?v=bjtDsd0g468&rco=1)

#### [Documentation](https://docs.serpbear.com/) | [Changelog](https://github.com/towfiqi/serpbear/blob/main/CHANGELOG.md) | [Docker Image](https://hub.docker.com/r/towfiqi/serpbear)

SerpBear is an Open Source Search Engine Position Tracking and Keyword Research App. It allows you to track your website's keyword positions in Google and get notified of their position change.

![Easy to Use Search Engine Rank Tracker](https://serpbear.b-cdn.net/serpbear_readme_v2.gif)

#### Features

- **Unlimited Keywords:** Add unlimited domains and unlimited keywords to track their SERP.
- **Email Notification:** Get notified of your keyword position changes daily/weekly/monthly through email.
- **SERP API:** SerpBear comes with built-in API that you can use for your marketing & data reporting tools.
- **Keyword Research:** Ability to research keywords and auto-generate keyword ideas from your tracked website's content by integrating your Google Ads test account.
- **Google Search Console Integration:** Get the actual visit count, impressions & more for Each keyword.
- **Mobile App:** Add the PWA app to your mobile for a better mobile experience.
- **Zero Cost to RUN:** Run the App on mogenius.com or Fly.io for free.

#### How it Works

The App uses a local [Unbrowse](https://unbrowse.ai) node (`http://127.0.0.1:7788`) exclusively to learn and replay Google search routes directly — no third-party paid SERP APIs or proxy pools.

The Keyword Research and keyword generation feature works by integrating your Google Ads test accounts into SerpBear. You can also view the added keyword's monthly search volume data once you [integrate Google Ads](https://docs.serpbear.com/miscellaneous/integrate-google-ads).

When you [integrate Google Search Console](https://docs.serpbear.com/miscellaneous/integrate-google-search-console), the app shows actual search visits for each tracked keywords. You can also discover new keywords, and find the most performing keywords, countries, pages.you will be able to view the actual visits count from Google Search for the tracked keywords.

#### Getting Started

- **Step 1:** Deploy & Run the App.
- **Step 2:** Access your App and Login.
- **Step 3:** Add your First domain.
- **Step 4:** Install and start a local Unbrowse node (`npm install -g unbrowse && unbrowse start`) and set `UNBROWSE_AGENT_TOKEN` (`unbrowse agent token`).
- **Step 5:** (Optional) Adjust the Unbrowse node URL in Settings → Scraper if it differs from `http://127.0.0.1:7788`.
- **Step 6:** Add your keywords and start tracking.
- **Step 7:** Optional. From the Settings panel, setup SMTP details to get notified of your keywords positions through email. You can use ElasticEmail and Sendpulse SMTP services that are free.

#### Free rank tracking with Unbrowse

Unbrowse is a local node that learns a site's own data route once and replays it over HTTP, with no browser after that. All 11 legacy paid/proxy scrapers (`serper`, `serpapi`, `scrapingant`, `scrapingrobot`, `searchapi`, `serply`, `spaceserp`, `valueserp`, `hasdata`, `crazyserp`, and `proxy`) have been removed from this fork — Unbrowse is the sole SERP engine, authenticated with `/v1/node/proof`, `x-unbrowse-signature` (v2 HMAC-SHA256), and `x-unbrowse-reply` verification. This project is not affiliated with the original SerpBear authors.

1. Install Unbrowse (Node.js 20.3 or newer) and start the node. The desktop app does the same.

   ```bash
   npm install -g unbrowse
   unbrowse start
   ```

   The node listens at `http://127.0.0.1:7788`. Docs: [unbrowse.ai](https://unbrowse.ai) and [github.com/unbrowse-ai/unbrowse](https://github.com/unbrowse-ai/unbrowse).

2. A default node accepts `POST /v1/do` only when the request is signed with a local agent token. The token is not sent. Print one on the machine that runs the node:

   ```bash
   unbrowse agent token
   ```

   Put the node address and, if you have a token, the token in the environment SerpBear runs in. The token is not a paid API key. Leave it empty and the request is sent unsigned, which a default node refuses.

   ```bash
   UNBROWSE_NODE=http://127.0.0.1:7788
   UNBROWSE_AGENT_TOKEN=
   ```

3. Unbrowse is selected by default. Optionally open Settings → Scraper to override the node URL. No paid scraper API key is required.

4. Add a domain and keywords. Each refresh posts this goal, with the keyword in the search URL `https://www.google.com/search?q=<keyword>&hl=<language>&gl=<country>&num=10`:

   `Google organic search results for a keyword (titles, urls, snippets, people also ask)`

   The first call can take a while. The node's reply says `how: learned` when it walked the page once, `how: called` when it replayed a route it already has, and `how: network` when it used a shared route. `how: browse` means the page needed clicks or a check. SerpBear records that as an error and does not invent a position.

Unbrowse reads public Google results. Keep the volume modest. Google can block the request, show a check, or change the page, and Unbrowse does not solve captchas, logins, or paywalls. This request does not set a city and does not ask for a separate mobile index. Country and language come from the keyword (`gl` and `hl`). The node accepts requests on `127.0.0.1` or `localhost` only, so SerpBear has to reach that address. Inside Docker, `127.0.0.1` is the container, not the host's node.

**Tech Stack**

- Next.js for Frontend & Backend.
- Sqlite for Database.

---

<div>
  <h3>Check out Pluton By the same author</h3>
  <br />
  <figure>
    <a href="https://github.com/plutonhq/pluton">
      <img src="https://docs.usepluton.com/assets/images/pluton-be6c5af7c03acc29d7e9c43e1399b811.gif" alt="Pluton Screenshot" />
    </a>
  </figure>
</div>
