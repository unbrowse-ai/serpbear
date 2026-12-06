import { dummyKeywords } from '../../__mocks__/data';
import unbrowseScraper, {
   GOOGLE_ORGANIC_GOAL,
   extractUnbrowseSerp,
   googleSearchURL,
   unbrowseNodeOrigin,
} from '../../scrapers/services/unbrowse';
import { keccak256, unbrowseRequestMac } from '../../scrapers/services/unbrowseSign';
import serper from '../../scrapers/services/serper';
import countries from '../../utils/countries';
import { getScraperClient, scrapeKeywordWithStrategy } from '../../utils/scraper';

jest.mock('cheerio', () => ({
   load: jest.fn(),
}));

const keyword = dummyKeywords[0];

const calledReply = {
   how: 'called',
   route: { id: 'route_1', site: 'www.google.com', what: GOOGLE_ORGANIC_GOAL },
   result: {
      ok: true,
      ms: 40,
      data: {
         organic_results: [
            { title: 'Other', url: 'https://other.example/a', snippet: 'a', position: 1 },
            { title: 'Compress', link: 'https://compressimage.io/blog', snippet: 'b', position: 2 },
            { title: 'Third', url: 'https://third.example/', snippet: 'c' },
         ],
         people_also_ask: [
            { title: 'People also ask', url: 'https://paa.example/q' },
         ],
      },
      error: null,
   },
};

const settings = {
   scraper_type: 'unbrowse',
   unbrowse_url: '',
   notification_interval: 'never',
   notification_email: '',
   notification_email_from: '',
   notification_email_from_name: 'SerpBear',
   smtp_server: '',
   smtp_port: '',
   search_console: false,
   search_console_client_email: '',
   search_console_private_key: '',
   keywordsColumns: [],
   scrape_strategy: 'basic' as const,
};

function hex(bytes: Uint8Array): string {
   return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function requestInit(index = 0): { body?: string, method?: string, headers?: Record<string, string> } {
   return (fetchMock.mock.calls[index][1] || {}) as { body?: string, method?: string, headers?: Record<string, string> };
}

async function readBody(client: Promise<unknown>): Promise<{ how?: string }> {
   const response = await client as { json: () => Promise<{ how?: string }> };
   return response.json();
}

describe('Unbrowse scraper', () => {
   const previousToken = process.env.UNBROWSE_AGENT_TOKEN;
   const previousUrl = process.env.UNBROWSE_URL;

   beforeEach(() => {
      fetchMock.resetMocks();
      delete process.env.UNBROWSE_AGENT_TOKEN;
      delete process.env.UNBROWSE_URL;
   });

   afterAll(() => {
      if (previousToken === undefined) delete process.env.UNBROWSE_AGENT_TOKEN;
      else process.env.UNBROWSE_AGENT_TOKEN = previousToken;
      if (previousUrl === undefined) delete process.env.UNBROWSE_URL;
      else process.env.UNBROWSE_URL = previousUrl;
   });

   it('maps a mocked called reply onto title, url, and position, and skips people also ask', () => {
      const extracted = extractUnbrowseSerp(JSON.stringify(calledReply));
      expect(extracted).toEqual([
         { title: 'Other', url: 'https://other.example/a', position: 1 },
         { title: 'Compress', url: 'https://compressimage.io/blog', position: 2 },
         { title: 'Third', url: 'https://third.example/', position: 3 },
      ]);
   });

   it('reads parallel title and url arrays from result.data', () => {
      const extracted = extractUnbrowseSerp(JSON.stringify({
         how: 'learned',
         result: {
            ok: true,
            data: {
               titles: ['One', 'Two'],
               urls: ['https://one.example/', 'https://two.example/'],
               snippets: ['s1', 's2'],
            },
         },
      }));
      expect(extracted.map((item) => item.url)).toEqual(['https://one.example/', 'https://two.example/']);
   });

   it('refuses a browse reply instead of inventing positions', () => {
      expect(() => extractUnbrowseSerp(JSON.stringify({
         how: 'browse',
         site: 'www.google.com',
         page: 'snapshot',
         why: 'the page asks for a check',
      }))).toThrow(/check/);
   });

   it('refuses a failed call', () => {
      expect(() => extractUnbrowseSerp(JSON.stringify({
         how: 'called',
         result: { ok: false, data: null, error: 'the route needs a value for q' },
      }))).toThrow(/value for q/);
   });

   it('posts the documented goal and the known Google search URL', async () => {
      fetchMock.mockResponseOnce(JSON.stringify(calledReply));
      const client = getScraperClient(keyword, settings, unbrowseScraper, { start: 0, num: 10, page: 1 });
      expect(client).not.toBe(false);
      if (!client) return;
      const body = await readBody(client);
      expect(body.how).toBe('called');
      expect(fetchMock.mock.calls[0][0]).toBe('http://127.0.0.1:7788/v1/do');
      const sent = JSON.parse(String(requestInit().body));
      expect(sent.goal).toBe(GOOGLE_ORGANIC_GOAL);
      expect(sent.url).toBe('https://www.google.com/search?q=compress%20image&hl=en&gl=us&num=10');
      expect(sent.fields).toEqual(['*']);
      expect(sent.session).toBe('serpbear');
      expect(requestInit().method).toBe('POST');
      expect(requestInit().headers?.['x-unbrowse-signature']).toBeUndefined();
   });

   it('adds start on later pages and keeps num at 10', () => {
      const url = googleSearchURL(keyword, countries, { start: 10, num: 100, page: 2 });
      expect(url).toBe('https://www.google.com/search?q=compress%20image&hl=en&gl=us&num=10&start=10');
   });

   it('follows a working reply and then reads the result', async () => {
      fetchMock.mockResponseOnce(JSON.stringify({ how: 'working', ask: 'ask-1', phase: 'learning' }));
      fetchMock.mockResponseOnce(JSON.stringify(calledReply));
      const client = getScraperClient(keyword, settings, unbrowseScraper, { start: 0, num: 10, page: 1 });
      if (!client) throw new Error('no client');
      const body = await readBody(client);
      expect(body.how).toBe('called');
      expect(fetchMock.mock.calls).toHaveLength(2);
      const followUp = JSON.parse(String(requestInit(1).body));
      expect(followUp).toMatchObject({ ask: 'ask-1', session: 'serpbear' });
   });

   it('returns the domain position from a mocked node', async () => {
      fetchMock.mockResponseOnce(JSON.stringify(calledReply));
      const refreshed = await scrapeKeywordWithStrategy(keyword, settings);
      expect(refreshed).toMatchObject({
         keyword: 'compress image',
         position: 2,
         url: 'https://compressimage.io/blog',
         error: false,
      });
   });

   it('reports a browse reply as a scrape error', async () => {
      fetchMock.mockResponseOnce(JSON.stringify({
         how: 'browse',
         site: 'www.google.com',
         page: 'snapshot',
         why: 'the page asks for a check',
      }));
      const refreshed = await scrapeKeywordWithStrategy(keyword, settings);
      expect(refreshed && refreshed.error).toEqual(expect.stringContaining('check'));
   });

   it('surfaces an HTTP error from the node', async () => {
      fetchMock.mockResponseOnce(JSON.stringify({ error: 'the node refused this request' }), { status: 401 });
      const refreshed = await scrapeKeywordWithStrategy(keyword, settings);
      expect(refreshed && refreshed.error).toEqual(expect.stringContaining('refused'));
   });

   it('signs the request when UNBROWSE_AGENT_TOKEN is set', async () => {
      process.env.UNBROWSE_AGENT_TOKEN = 'local-agent-token';
      fetchMock.mockResponseOnce(JSON.stringify(calledReply));
      const client = getScraperClient(keyword, settings, unbrowseScraper, { start: 0, num: 10, page: 1 });
      if (!client) throw new Error('no client');
      await client;
      const headers = requestInit().headers || {};
      expect(headers['x-unbrowse-key']).toMatch(/^[0-9a-f]{64}$/);
      expect(headers['x-unbrowse-signature']).toMatch(/^[0-9a-f]{64}$/);
      expect(headers['x-unbrowse-nonce']).toMatch(/^[0-9a-f]{32}$/);
      expect(headers.Authorization).toBeUndefined();
      expect(JSON.stringify(requestInit().body)).not.toContain('local-agent-token');
   });

   it('uses UNBROWSE_URL and rejects a non-http node address', () => {
      expect(unbrowseNodeOrigin({ ...settings, unbrowse_url: 'http://localhost:7788/ignored' })).toBe('http://localhost:7788');
      process.env.UNBROWSE_URL = 'http://127.0.0.1:7799';
      expect(unbrowseNodeOrigin({ ...settings, unbrowse_url: '' })).toBe('http://127.0.0.1:7799');
      expect(unbrowseNodeOrigin({ ...settings, unbrowse_url: 'ftp://127.0.0.1:7788' })).toBe('');
   });

   it('still GETs Serper when that scraper is selected', () => {
      fetchMock.mockResponseOnce('{}');
      const client = getScraperClient(
         keyword,
         { ...settings, scraper_type: 'serper', scaping_api: 'test-key' },
         serper,
         { start: 0, num: 10, page: 1 },
      );
      expect(client).not.toBe(false);
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url.startsWith('https://google.serper.dev/search?')).toBe(true);
      expect(fetchMock.mock.calls[0][1]?.method).toBe('GET');
   });

   it('matches the node signing inputs', () => {
      expect(hex(keccak256(new Uint8Array()))).toBe('c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
      expect(hex(keccak256(Uint8Array.from(Buffer.from('abc', 'utf8'))))).toBe('4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
      expect(unbrowseRequestMac('tok', 'POST', '127.0.0.1:7788', '/v1/do', '{"a":1}', 1700000000, 'abc'))
         .toBe('39df4daf69ddba828a3d108b1e53fb778203e30bacec2982c836f0c2042d2dc3');
   });
});

const describeLive = process.env.UNBROWSE_LIVE === '1' ? describe : describe.skip;

describeLive('Unbrowse live node', () => {
   it('reads organic results when the node is reachable', async () => {
      fetchMock.disableMocks();
      const base = process.env.UNBROWSE_URL || 'http://127.0.0.1:7788';
      try {
         const health = await fetch(`${base}/v1/health`, { signal: AbortSignal.timeout(2000) });
         expect(health.ok).toBe(true);
         const refreshed = await scrapeKeywordWithStrategy(
            { ...keyword, keyword: 'serpbear' },
            { ...settings, unbrowse_url: base },
         );
         expect(refreshed && refreshed.error).toBe(false);
         expect(refreshed && refreshed.result.some((item) => item.url && !item.skipped)).toBe(true);
      } finally {
         fetchMock.enableMocks();
      }
   }, 360000);
});
