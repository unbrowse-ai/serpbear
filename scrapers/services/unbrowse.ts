import { proveUnbrowseNode, signUnbrowseRequest, verifyUnbrowseReply } from './unbrowseSign';

/** Documented goal that returns organic Google results from a local Unbrowse node. */
export const GOOGLE_ORGANIC_GOAL = 'Google organic search results for a keyword (titles, urls, snippets, people also ask)';

export const DEFAULT_UNBROWSE_URL = 'http://127.0.0.1:7788';

/** The node caps one `do` wait at 300s. Leave a little room for the HTTP call around it. */
export const UNBROWSE_TIMEOUT_MS = 330000;
export const UNBROWSE_WAIT_MS = 300000;

const PREFERRED_KEYS = ['organic_results', 'organic', 'organicResults', 'search_results', 'results', 'items', 'links'];
const SKIP_KEYS = new Set([
   'people_also_ask',
   'peopleAlsoAsk',
   'related_questions',
   'relatedQuestions',
   'paa',
   'ads',
   'ad_results',
   'paid_results',
   'knowledge_graph',
   'state',
]);

const NOISE_LINK_TEXT = /^(read more|privacy policy|terms|about|settings|help|feedback|sign in|more results from |next|previous|images|videos|news|shopping|maps|books|flights|finance)$/i;

export function unbrowseNodeOrigin(settings?: Partial<SettingsType>): string {
   const raw = (
      settings?.unbrowse_url
      || process.env.UNBROWSE_NODE
      || process.env.UNBROWSE_URL
      || DEFAULT_UNBROWSE_URL
   ).trim();
   try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return parsed.origin;
   } catch (error) {
      return '';
   }
}

/** Public Google search URL. The keyword is the query, which Unbrowse uses as the route input. */
export function googleSearchURL(keyword: KeywordType, countryData: countryData, pagination?: ScraperPagination): string {
   const countryCode = (keyword.country || 'US').toUpperCase();
   const lang = (countryData[countryCode] && countryData[countryCode][2]) || 'en';
   const start = pagination?.start || 0;
   const q = encodeURIComponent(keyword.keyword);
   let url = `https://www.google.com/search?q=${q}&hl=${encodeURIComponent(lang)}&gl=${encodeURIComponent(countryCode.toLowerCase())}&num=10`;
   if (start > 0) url += `&start=${start}`;
   return url;
}

function isGoogleHost(hostname: string): boolean {
   const lower = hostname.toLowerCase();
   return lower === 'google.com' || lower.endsWith('.google.com');
}

function cleanUrl(raw: string): string {
   try {
      const parsed = new URL(raw);
      if (isGoogleHost(parsed.hostname) && parsed.pathname === '/url') {
         const target = parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
         if (/^https?:\/\//i.test(target)) return target;
      }
   } catch (error) {
      return raw;
   }
   return raw;
}

function isGoogleRedirect(raw: string): boolean {
   try {
      const parsed = new URL(raw);
      return isGoogleHost(parsed.hostname) && (parsed.pathname === '/goto' || parsed.pathname === '/url');
   } catch (error) {
      return false;
   }
}

function isInternalGoogleUrl(raw: string): boolean {
   try {
      const parsed = new URL(raw);
      if (!isGoogleHost(parsed.hostname)) return false;
      if (parsed.pathname === '/goto' || parsed.pathname === '/url') return false;
      return true;
   } catch (error) {
      return false;
   }
}

function collapseDoubledTitle(rawTitle: string): string {
   const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
   const words = cleaned.split(' ');
   if (words.length >= 2 && words.length % 2 === 0) {
      const half = words.length / 2;
      const left = words.slice(0, half).join(' ');
      const right = words.slice(half).join(' ');
      if (left.toLowerCase() === right.toLowerCase()) {
         return left;
      }
   }
   return cleaned;
}

/**
 * Reconstruct a destination URL and title from Google Search anchor text
 * such as: "Rust Programming Language Rust Programming Language https://www.rust-lang.org › en-US"
 * or: "The Rust Programming Language Reddit · r/rust 434.1K+ followers".
 */
function parseDomLinkText(text: string): { title: string; url: string } | null {
   const trimmed = text.replace(/\s+/g, ' ').trim();
   if (!trimmed || NOISE_LINK_TEXT.test(trimmed)) return null;

   const crumbMatch = trimmed.match(/(https?:\/\/[^\s›]+(?:\s*›\s*[^\s›]+)*)/i);
   if (crumbMatch && crumbMatch.index !== undefined) {
      const rawBefore = trimmed.slice(0, crumbMatch.index).trim();
      const parts = crumbMatch[1].split(/\s*›\s*/).map((p) => p.trim()).filter(Boolean);
      const basePart = parts[0].replace(/\.{3}$|…$/, '');
      try {
         const baseUrl = new URL(basePart);
         if (isGoogleHost(baseUrl.hostname)) return null;
         const cleanSegs = parts
            .slice(1)
            .filter((seg) => seg && !seg.includes('...') && !seg.includes('…'));
         const pathPrefix = baseUrl.pathname.replace(/\/+$/, '');
         const fullPath = cleanSegs.length > 0
            ? `${pathPrefix}/${cleanSegs.map((s) => encodeURIComponent(s)).join('/')}`
            : (baseUrl.pathname || '/');
         const finalUrl = `${baseUrl.origin}${fullPath}`;
         const title = collapseDoubledTitle(rawBefore || baseUrl.hostname);
         return { title, url: finalUrl };
      } catch (error) {
         return null;
      }
   }

   const redditMatch = trimmed.match(/^(.*?)\s+Reddit\s*·\s*(r\/[A-Za-z0-9_]+)/i);
   if (redditMatch) {
      const title = collapseDoubledTitle(redditMatch[1] || redditMatch[2]);
      return { title, url: `https://www.reddit.com/${redditMatch[2]}` };
   }

   return null;
}

function rowsFromArray(list: unknown[]): scraperExtractedItem[] {
   const rows: scraperExtractedItem[] = [];
   list.forEach((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      const record = item as Record<string, unknown>;
      const rawTitle = typeof record.title === 'string' ? record.title.trim() : '';
      const rawText = typeof record.text === 'string' ? record.text.trim() : '';
      const rawUrl = [record.url, record.link, record.href, record.uri].find((value) => typeof value === 'string') as string | undefined;
      let url = rawUrl ? cleanUrl(rawUrl) : '';
      let title = rawTitle;

      if (url && isInternalGoogleUrl(url)) return;

      if (url && isGoogleRedirect(url)) {
         // Google wraps signed-in outbound SERP links as /goto?url=CAES...
         // Recover the actual organic URL from the breadcrumb embedded in link.text.
         const parsed = parseDomLinkText(rawText || rawTitle);
         if (!parsed) return;
         title = rawTitle || parsed.title;
         url = parsed.url;
      } else if (!title && rawText) {
         if (NOISE_LINK_TEXT.test(rawText)) return;
         const parsed = parseDomLinkText(rawText);
         title = parsed ? parsed.title : collapseDoubledTitle(rawText);
      }

      if (!title || !/^https?:\/\//i.test(url)) return;
      let position = rows.length + 1;
      if (typeof record.position === 'number') position = record.position;
      else if (typeof record.rank === 'number') position = record.rank;
      rows.push({ title, url, position });
   });
   return rows;
}

function fromParallel(record: Record<string, unknown>): scraperExtractedItem[] {
   const { titles } = record;
   const urls = record.urls || record.links;
   if (!Array.isArray(titles) || !Array.isArray(urls)) return [];
   const rows: scraperExtractedItem[] = [];
   titles.forEach((title, index) => {
      const url = urls[index];
      if (typeof title === 'string' && typeof url === 'string' && /^https?:\/\//i.test(url)) {
         rows.push({ title, url: cleanUrl(url), position: index + 1 });
      }
   });
   return rows;
}

function walk(node: unknown, key: string, out: scraperExtractedItem[], depth: number): void {
   if (depth > 8 || node == null || SKIP_KEYS.has(key)) return;
   if (Array.isArray(node)) {
      const rows = rowsFromArray(node);
      if (rows.length > 0) {
         out.push(...rows);
      } else {
         node.forEach((child) => walk(child, key, out, depth + 1));
      }
      return;
   }
   if (typeof node !== 'object') return;
   const record = node as Record<string, unknown>;
   for (let i = 0; i < PREFERRED_KEYS.length; i += 1) {
      const preferred = PREFERRED_KEYS[i];
      if (preferred in record) {
         const before = out.length;
         walk(record[preferred], preferred, out, depth + 1);
         if (out.length > before) return;
      }
   }
   const entries = Object.entries(record);
   for (let i = 0; i < entries.length; i += 1) {
      const [childKey, value] = entries[i];
      if (!PREFERRED_KEYS.includes(childKey)) {
         const before = out.length;
         walk(value, childKey, out, depth + 1);
         if (out.length > before) return;
      }
   }
}

export function extractOrganic(data: unknown): scraperExtractedItem[] {
   const out: scraperExtractedItem[] = [];
   if (data && typeof data === 'object' && !Array.isArray(data)) {
      const record = data as Record<string, unknown>;
      const hasPreferred = PREFERRED_KEYS.some((key) => key in record);
      if (!hasPreferred) {
         const parallel = fromParallel(record);
         if (parallel.length > 0) return parallel;
      }
   }
   walk(data, '', out, 0);
   const seen = new Set<string>();
   const unique: scraperExtractedItem[] = [];
   out.sort((a, b) => a.position - b.position).forEach((item) => {
      const key = item.url.replace(/\/+$/, '').toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(item);
   });
   return unique.map((item, index) => ({ ...item, position: index + 1 }));
}

function failureMessage(body: Record<string, unknown>): string {
   const how = typeof body.how === 'string' ? body.how : '';
   if (how === 'browse') {
      const why = typeof body.why === 'string' && body.why ? body.why : 'the page needs interaction';
      return `Unbrowse did not return organic results (${why}). Google may be showing a check or a page this tracker cannot complete.`;
   }
   if (how === 'working') {
      return 'Unbrowse is still learning the Google search route. Try this keyword again in a minute.';
   }
   if (how && !['called', 'learned', 'network'].includes(how)) {
      return `Unbrowse could not return search results (how: ${how}).`;
   }
   const { result } = body;
   if (result && typeof result === 'object') {
      const call = result as Record<string, unknown>;
      if (call.ok === false) {
         return typeof call.error === 'string' && call.error ? call.error : 'Unbrowse call failed';
      }
   }
   if (typeof body.error === 'string' && body.error && !body.result) return body.error;
   return 'Unbrowse returned no organic Google results for this keyword';
}

/**
 * Map a POST /v1/do reply onto the positions SerpBear stores.
 * `how` of called, learned, or network carries result.data. browse and a failed call are errors.
 */
export function extractUnbrowseSerp(content: string | Record<string, unknown>): scraperExtractedItem[] {
   const body = typeof content === 'string' ? JSON.parse(content) : content;
   if (!body || typeof body !== 'object') {
      throw new Error('Unbrowse returned an empty response');
   }
   const record = body as Record<string, unknown>;
   const { how: rawHow, result, error } = record;
   const how = typeof rawHow === 'string' ? rawHow : '';
   if (how === 'browse' || how === 'working' || (how && !['called', 'learned', 'network'].includes(how))) {
      throw new Error(failureMessage(record));
   }
   const callOk = result && typeof result === 'object' ? (result as Record<string, unknown>).ok : undefined;
   if (callOk === false || (typeof error === 'string' && error && !result)) {
      throw new Error(failureMessage(record));
   }
   const data = result && typeof result === 'object'
      ? (result as Record<string, unknown>).data
      : record.data;
   const parsedData = typeof data === 'string' ? JSON.parse(data) : data;
   const items = extractOrganic(parsedData);
   if (items.length === 0) {
      throw new Error(failureMessage(record));
   }
   return items;
}

/**
 * Execute a single POST /v1/do call against the local Unbrowse node with mutual proof,
 * HMAC-SHA256 request signing, response signature verification, and how:"working" polling.
 */
export async function executeUnbrowseDo(
   origin: string,
   payload: Record<string, unknown>,
   timeoutMs: number = UNBROWSE_TIMEOUT_MS,
): Promise<Record<string, unknown>> {
   const token = (process.env.UNBROWSE_AGENT_TOKEN || '').trim();
   const apiURL = `${origin}/v1/do`;

   if (token) {
      await proveUnbrowseNode(token, origin, fetch, timeoutMs);
   }

   const send = async (bodyObj: Record<string, unknown>): Promise<Record<string, unknown>> => {
      const bodyStr = JSON.stringify(bodyObj);
      const { headers: sigHeaders, nonce } = signUnbrowseRequest(token, apiURL, bodyStr);
      const signal = timeoutMs > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
         ? AbortSignal.timeout(timeoutMs)
         : undefined;
      const response = await fetch(apiURL, {
         method: 'POST',
         headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...sigHeaders,
         },
         body: bodyStr,
         redirect: 'manual',
         signal,
      });
      if (response.status >= 300 && response.status < 400) {
         throw new Error(`Unbrowse node at ${origin} returned unexpected redirect (${response.status})`);
      }
      const rawText = typeof response.text === 'function'
         ? await response.text()
         : JSON.stringify(await response.json());
      if (token && !verifyUnbrowseReply(token, response.status, response.headers, rawText, nonce)) {
         throw new Error(`Unbrowse node reply signature verification failed for ${apiURL}`);
      }
      let parsed: Record<string, unknown> = {};
      try {
         parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
      } catch (error) {
         if (!response.ok) {
            throw new Error(`Unbrowse returned HTTP ${response.status}`);
         }
         throw new Error('Unbrowse returned non-JSON response');
      }
      if (!response.ok) {
         const msg = parsed.error || parsed.message || `Unbrowse returned HTTP ${response.status}`;
         throw new Error(typeof msg === 'string' ? msg : 'Unbrowse request failed');
      }
      return parsed;
   };

   let parsed = await send(payload);
   const deadline = Date.now() + (timeoutMs || UNBROWSE_TIMEOUT_MS);
   const session = typeof payload.session === 'string' ? payload.session : '';
   const waitMs = payload.wait_ms;

   for (let attempt = 0; attempt < 6 && Date.now() < deadline; attempt += 1) {
      if (parsed.how !== 'working' || typeof parsed.ask !== 'string' || !parsed.ask) {
         return parsed;
      }
      const followUp: Record<string, unknown> = { ask: parsed.ask };
      if (session) followUp.session = session;
      if (waitMs) followUp.wait_ms = waitMs;
      // eslint-disable-next-line no-await-in-loop
      parsed = await send(followUp);
   }
   return parsed;
}

const unbrowse: ScraperSettings = {
   id: 'unbrowse',
   name: 'Unbrowse (free, local)',
   website: 'unbrowse.ai',
   allowsCity: false,
   requiresApiKey: false,
   timeoutMs: UNBROWSE_TIMEOUT_MS,
   scrapeURL: (keyword, settings) => {
      const origin = unbrowseNodeOrigin(settings);
      return origin ? `${origin}/v1/do` : '';
   },
   scrapeBody: (keyword, settings, countries, pagination) => ({
      goal: GOOGLE_ORGANIC_GOAL,
      url: googleSearchURL(keyword, countries, pagination),
      fields: ['*'],
      session: 'serpbear',
      wait_ms: UNBROWSE_WAIT_MS,
   }),
   serpExtractor: extractUnbrowseSerp,
};

export default unbrowse;
