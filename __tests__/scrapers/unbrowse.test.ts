import allScrapers from '../../scrapers/index';
import {
   extractOrganic,
   extractUnbrowseSerp,
   GOOGLE_ORGANIC_GOAL,
   unbrowseNodeOrigin,
} from '../../scrapers/services/unbrowse';
import {
   expectedNodeProof,
   keccak256,
   tokenKey,
   unbrowseReplyMac,
   unbrowseRequestMac,
} from '../../scrapers/services/unbrowseSign';
import { getScraperClient, scrapeKeywordWithStrategy } from '../../utils/scraper';

const keyword: KeywordType = {
   ID: 1,
   keyword: 'rust programming language',
   device: 'desktop',
   country: 'US',
   domain: 'rust-lang.org',
   lastUpdated: '',
   added: '',
   position: 0,
   volume: 0,
   sticky: false,
   history: {},
   lastResult: [],
   url: '',
   tags: [],
   updating: false,
   lastUpdateError: false,
};

const settings: SettingsType = {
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
   scrape_strategy: 'basic',
};

function mockJsonResponse(body: unknown, status: number = 200, headers: Record<string, string> = {}) {
   const text = JSON.stringify(body);
   return {
      ok: status >= 200 && status < 300,
      status,
      headers: {
         get: (k: string) => headers[k.toLowerCase()] || headers[k] || null,
      },
      text: async () => text,
      json: async () => body,
   };
}

describe('Unbrowse-only scraper', () => {
   const origFetch = global.fetch;
   const origEnv = { ...process.env };

   beforeEach(() => {
      delete process.env.UNBROWSE_AGENT_TOKEN;
      delete process.env.UNBROWSE_NODE;
      delete process.env.UNBROWSE_URL;
   });

   afterEach(() => {
      global.fetch = origFetch;
      process.env = { ...origEnv };
   });

   it('registers only Unbrowse in scrapers/index.ts', () => {
      expect(allScrapers.map((s) => s.id)).toEqual(['unbrowse']);
   });

   it('resolves UNBROWSE_NODE, UNBROWSE_URL, settings.unbrowse_url, and rejects non-http(s)', () => {
      expect(unbrowseNodeOrigin(settings)).toBe('http://127.0.0.1:7788');
      process.env.UNBROWSE_URL = 'http://127.0.0.1:7799';
      expect(unbrowseNodeOrigin(settings)).toBe('http://127.0.0.1:7799');
      process.env.UNBROWSE_NODE = 'http://127.0.0.1:7790';
      expect(unbrowseNodeOrigin(settings)).toBe('http://127.0.0.1:7790');
      expect(unbrowseNodeOrigin({ ...settings, unbrowse_url: 'http://localhost:8888/ignored' })).toBe('http://localhost:8888');
      expect(unbrowseNodeOrigin({ ...settings, unbrowse_url: 'ftp://127.0.0.1:7788' })).toBe('');
   });

   it('extracts organic results from real Unbrowse DOM links[] with Google /goto redirects', () => {
      const domData = {
         title: 'rust programming language - Google Search',
         text: 'Search Results...',
         links: [
            {
               text: 'Rust Programming Language Rust Programming Language https://www.rust-lang.org › en-US',
               url: 'https://www.google.com/goto?url=CAESWgHEIkXX',
            },
            { text: 'Learn Rust', url: 'https://www.google.com/goto?url=CAESVwHEIkXX' },
            { text: 'More results from rust-lang.org »', url: 'https://www.google.com/search?q=rust+site:rust-lang.org' },
            {
               text: 'Rust (programming language) Wikipedia https://en.wikipedia.org › wiki › Rust_(programming_l...',
               url: 'https://www.google.com/goto?url=CAESdAHEIkXX',
            },
            { text: 'Read more', url: 'https://www.google.com/goto?url=CAES4wEB' },
            {
               text: 'The Rust Programming Language Reddit · r/rust 434.1K+ followers',
               url: 'https://www.google.com/goto?url=CAESWQHE',
            },
         ],
      };
      const items = extractOrganic(domData);
      expect(items).toEqual([
         { title: 'Rust Programming Language', url: 'https://www.rust-lang.org/en-US', position: 1 },
         { title: 'Rust (programming language) Wikipedia', url: 'https://en.wikipedia.org/wiki', position: 2 },
         { title: 'The Rust Programming Language', url: 'https://www.reddit.com/r/rust', position: 3 },
      ]);
   });

   it('extracts organic results from structured organic_results arrays and skips ads/PAA', () => {
      const items = extractUnbrowseSerp({
         how: 'called',
         result: {
            ok: true,
            data: {
               ads: [{ title: 'Ad', url: 'https://ad.example' }],
               people_also_ask: [{ title: 'PAA', url: 'https://paa.example' }],
               organic_results: [
                  { title: 'Rust', url: 'https://www.google.com/url?q=https://www.rust-lang.org/' },
                  { title: 'Wiki', link: 'https://en.wikipedia.org/wiki/Rust' },
               ],
            },
         },
      });
      expect(items).toEqual([
         { title: 'Rust', url: 'https://www.rust-lang.org/', position: 1 },
         { title: 'Wiki', url: 'https://en.wikipedia.org/wiki/Rust', position: 2 },
      ]);
   });

   it('performs /v1/node/proof challenge, signs request, and verifies x-unbrowse-reply when token is set', async () => {
      const token = 'test-agent-token-xyz';
      process.env.UNBROWSE_AGENT_TOKEN = token;
      const calls: { url: string; init: any }[] = [];
      global.fetch = jest.fn(async (input: any, init: any) => {
         const url = String(input);
         calls.push({ url, init });
         if (url.includes('/v1/node/proof')) {
            const u = new URL(url);
            const chHex = u.searchParams.get('challenge') || '';
            expect(u.searchParams.get('key')).toBe(tokenKey(token));
            const chBytes = Uint8Array.from(Buffer.from(chHex, 'hex'));
            return mockJsonResponse({ agent: expectedNodeProof(token, 7788, chBytes) });
         }
         const nonce = init.headers['x-unbrowse-nonce'];
         const replyBody = {
            how: 'called',
            result: {
               ok: true,
               data: { organic_results: [{ title: 'Rust', url: 'https://www.rust-lang.org/' }] },
            },
         };
         const raw = JSON.stringify(replyBody);
         return mockJsonResponse(replyBody, 200, {
            'x-unbrowse-reply': unbrowseReplyMac(token, 200, raw, nonce),
         });
      }) as any;

      const refreshed = await scrapeKeywordWithStrategy(keyword, settings);
      expect(refreshed).not.toBe(false);
      if (refreshed) {
         expect(refreshed.error).toBe(false);
         expect(refreshed.position).toBe(1);
         expect(refreshed.url).toBe('https://www.rust-lang.org/');
      }
      expect(calls).toHaveLength(2);
      expect(calls[0].url).toContain('/v1/node/proof?');
      expect(calls[1].url).toBe('http://127.0.0.1:7788/v1/do');
      expect(JSON.parse(calls[1].init.body).goal).toBe(GOOGLE_ORGANIC_GOAL);
   });

   it('rejects responses with missing/invalid x-unbrowse-reply when token is set', async () => {
      const token = 'test-agent-token-xyz';
      process.env.UNBROWSE_AGENT_TOKEN = token;
      global.fetch = jest.fn(async (input: any) => {
         const url = String(input);
         if (url.includes('/v1/node/proof')) {
            const u = new URL(url);
            const chBytes = Uint8Array.from(Buffer.from(u.searchParams.get('challenge') || '', 'hex'));
            return mockJsonResponse({ agent: expectedNodeProof(token, 7788, chBytes) });
         }
         return mockJsonResponse({ how: 'called', result: { ok: true, data: {} } }, 200, {
            'x-unbrowse-reply': '0'.repeat(64),
         });
      }) as any;

      const refreshed = await scrapeKeywordWithStrategy(keyword, settings);
      expect(refreshed && refreshed.error).toContain('signature verification failed');
   });

   it('follows how:working polling and fails cleanly on how:browse', async () => {
      let step = 0;
      global.fetch = jest.fn(async () => {
         step += 1;
         if (step === 1) return mockJsonResponse({ how: 'working', ask: 'ask-1' });
         return mockJsonResponse({ how: 'browse', why: 'captcha shown' });
      }) as any;

      const refreshed = await scrapeKeywordWithStrategy(keyword, settings);
      expect(step).toBe(2);
      expect(refreshed && refreshed.error).toContain('captcha shown');
   });

   it('returns false from getScraperClient for invalid node URL and verifies deterministic Keccak/HMAC', () => {
      expect(getScraperClient(keyword, { ...settings, unbrowse_url: 'ftp://bad' })).toBe(false);
      expect(Buffer.from(keccak256(new Uint8Array())).toString('hex')).toBe(
         'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470',
      );
      expect(Buffer.from(keccak256(Uint8Array.from(Buffer.from('abc', 'utf8')))).toString('hex')).toBe(
         '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45',
      );
      expect(unbrowseRequestMac('tok', 'POST', '127.0.0.1:7788', '/v1/do', '{"a":1}', 1700000000, 'abc')).toBe(
         '39df4daf69ddba828a3d108b1e53fb778203e30bacec2982c836f0c2042d2dc3',
      );
   });
});
