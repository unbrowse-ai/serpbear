import { signUnbrowseRequest } from './unbrowseSign';

/** Documented goal that returns organic Google results from a local Unbrowse node. */
export const GOOGLE_ORGANIC_GOAL = 'Google organic search results for a keyword (titles, urls, snippets, people also ask)';

export const DEFAULT_UNBROWSE_URL = 'http://127.0.0.1:7788';

/** The node caps one `do` wait at 300s. Leave a little room for the HTTP call around it. */
const UNBROWSE_TIMEOUT_MS = 330000;
const UNBROWSE_WAIT_MS = 300000;

const PREFERRED_KEYS = ['organic_results', 'organic', 'organicResults', 'search_results', 'results', 'items'];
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
]);

export function unbrowseNodeOrigin(settings: SettingsType): string {
   const raw = (settings.unbrowse_url || process.env.UNBROWSE_URL || DEFAULT_UNBROWSE_URL).trim();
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

function cleanUrl(raw: string): string {
   try {
      const parsed = new URL(raw);
      const googleHost = parsed.hostname === 'www.google.com' || parsed.hostname.endsWith('.google.com');
      if (googleHost && parsed.pathname === '/url') {
         const target = parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
         if (target.startsWith('http')) return target;
      }
   } catch (error) {
      return raw;
   }
   return raw;
}

function rowsFromArray(list: unknown[]): scraperExtractedItem[] {
   const rows: scraperExtractedItem[] = [];
   list.forEach((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return;
      const record = item as Record<string, unknown>;
      const title = typeof record.title === 'string' ? record.title : '';
      const rawUrl = [record.url, record.link, record.href, record.uri].find((value) => typeof value === 'string') as string | undefined;
      const url = rawUrl ? cleanUrl(rawUrl) : '';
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
      const key = item.url.replace(/\/+$/, '');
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
export function extractUnbrowseSerp(content: string): scraperExtractedItem[] {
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

const unbrowse: ScraperSettings = {
   id: 'unbrowse',
   name: 'Unbrowse (free, local)',
   website: 'unbrowse.ai',
   allowsCity: false,
   requiresApiKey: false,
   useFullResponse: true,
   pollWhileWorking: true,
   timeoutMs: UNBROWSE_TIMEOUT_MS,
   resultObjectKey: 'result',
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
   signHeaders: (url, body) => {
      const token = (process.env.UNBROWSE_AGENT_TOKEN || '').trim();
      return Promise.resolve(signUnbrowseRequest(token, url, body));
   },
   serpExtractor: extractUnbrowseSerp,
};

export default unbrowse;
