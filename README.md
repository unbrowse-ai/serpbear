> [!NOTE]
> Check out the new Open-source Backup management app, [Pluton](https://github.com/plutonhq/pluton) by the same author.

---

![SerpBear](https://i.imgur.com/0S2zIH3.png)

# SerpBear

> Fork of [towfiqi/serpbear](https://github.com/towfiqi/serpbear) (MIT). Not affiliated with or endorsed by the original authors. This fork adds a local Unbrowse scraper next to the existing ones.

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

The App uses third party website scrapers like ScrapingAnt, ScrapingRobot, SearchApi, SerpApi, HasData, a local Unbrowse node, or Your given Proxy ips to scrape google search results to see if your domain appears in the search result for the given keyword.

The Keyword Research and keyword generation feature works by integrating your Google Ads test accounts into SerpBear. You can also view the added keyword's monthly search volume data once you [integrate Google Ads](https://docs.serpbear.com/miscellaneous/integrate-google-ads).

When you [integrate Google Search Console](https://docs.serpbear.com/miscellaneous/integrate-google-search-console), the app shows actual search visits for each tracked keywords. You can also discover new keywords, and find the most performing keywords, countries, pages.you will be able to view the actual visits count from Google Search for the tracked keywords.

#### Getting Started

- **Step 1:** Deploy & Run the App.
- **Step 2:** Access your App and Login.
- **Step 3:** Add your First domain.
- **Step 4:** Get a free API key from ScrapingRobot or select a paid provider (see below). Skip this if you want to use proxy IPs, or choose Unbrowse to track with a local node and no API key (see Free rank tracking with Unbrowse).
- **Step 5:** Setup the Scraping API/Proxy from the App's Settings interface.
- **Step 6:** Add your keywords and start tracking.
- **Step 7:** Optional. From the Settings panel, setup SMTP details to get notified of your keywords positions through email. You can use ElasticEmail and Sendpulse SMTP services that are free.

#### Free rank tracking with Unbrowse

Unbrowse is a local node that learns a site's own data route once and replays it over HTTP, with no browser after that. This fork can use it to read public Google results without a Serper, SerpAPI, or ScraperAPI key. Those paid scrapers stay in Settings and work as before. This project is not affiliated with the original SerpBear authors.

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
   UNBROWSE_URL=http://127.0.0.1:7788
   UNBROWSE_AGENT_TOKEN=
   ```

3. In SerpBear open Settings, then Scraper, and choose **Unbrowse (free, local)**. Set the node URL if it is not the default. No scraper API key is required. Save.

4. Add a domain and keywords. Each refresh posts this goal, with the keyword in the search URL `https://www.google.com/search?q=<keyword>&hl=<language>&gl=<country>&num=10`:

   `Google organic search results for a keyword (titles, urls, snippets, people also ask)`

   The first call can take a while. The node's reply says `how: learned` when it walked the page once, `how: called` when it replayed a route it already has, and `how: network` when it used a shared route. `how: browse` means the page needed clicks or a check. SerpBear records that as an error and does not invent a position.

Unbrowse reads public Google results. Keep the volume modest. Google can block the request, show a check, or change the page, and Unbrowse does not solve captchas, logins, or paywalls. This request does not set a city and does not ask for a separate mobile index. Country and language come from the keyword (`gl` and `hl`). The node accepts requests on `127.0.0.1` or `localhost` only, so SerpBear has to reach that address. Inside Docker, `127.0.0.1` is the container, not the host's node.

To use a paid scraper again, change Scraping Method back to that provider and save its API key.

#### SerpBear Integrates with popular SERP scraping services

If you don't want to use proxies, you can use third party Scraping services to scrape Google Search results.

| Service           | Cost          | SERP Lookup     | API | Scraping Performance |
| ----------------- | ------------- | --------------- | --- | -------------------- |
| Unbrowse (local)  | Free          | your own node   | Local HTTP | Public Google results; keep volume modest |
| serper.dev        | Pay As You Go | $1.00/1000 req  | No  | Great                |
| serply.io         | $49/mo        | 5000/mo         | Yes | Good                 |
| serpapi.com       | From $50/mo   | From 5,000/mo   | Yes | Good                 |
| SearchApi.io      | From $40/mo   | From 10,000/mo  | Yes | Good                 |
| valueserp.com     | Pay As You Go | $2.50/1000 req  | No  | Good                 |
| hasdata.com       | From $29/mo   | From 10,000/mo  | Yes | Good                 |
| crazyserp.com     | From $47/mo   | From 100,000/mo | Yes | Good                 |
| spaceserp.com     | $59/lifetime  | 15,000/mo       | Yes | Doesn't work Anymore |
| scrapingant.com   | From $19/mo   | 100,000/mo      | Yes | Doesn't work Anymore |
| scrapingrobot.com | Free          | 5000/mo         | Yes | Doesn't work Anymore |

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
