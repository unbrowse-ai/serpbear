import { readFile, writeFile } from 'fs/promises';
import countries from './countries';
import unbrowse, {
   executeUnbrowseDo,
   extractUnbrowseSerp,
   UNBROWSE_TIMEOUT_MS,
   unbrowseNodeOrigin,
} from '../scrapers/services/unbrowse';

type SearchResult = {
   title: string,
   url: string,
   position: number,
}

type PageScrapeResult = {
   results: SearchResult[],
   error?: string,
}

type SERPObject = {
   position: number,
   url: string,
}

export type RefreshResult = false | {
   ID: number,
   keyword: string,
   position: number,
   url: string,
   result: KeywordLastResult[],
   error?: boolean | string,
}

const TOTAL_PAGES = 10;
const PAGE_SIZE = 10;

/**
 * Create a single Unbrowse SERP lookup promise for a keyword page.
 */
export const getScraperClient = (
   keyword: KeywordType,
   settings: SettingsType,
   pagination?: ScraperPagination,
): Promise<Record<string, unknown>> | false => {
   const origin = unbrowseNodeOrigin(settings);
   if (!origin) return false;
   const body = unbrowse.scrapeBody(keyword, settings, countries, pagination);
   return executeUnbrowseDo(origin, body, unbrowse.timeoutMs || UNBROWSE_TIMEOUT_MS);
};

/**
 * Fetch a single page of Google Search results through Unbrowse with absolute position offsets applied.
 */
const scrapeSinglePage = async (
   keyword: KeywordType,
   settings: SettingsType,
   pagination: ScraperPagination,
): Promise<PageScrapeResult> => {
   const client = getScraperClient(keyword, settings, pagination);
   if (!client) {
      return { results: [], error: 'Unbrowse node URL is missing or not an http(s) address' };
   }
   try {
      const res = await client;
      const extracted = extractUnbrowseSerp(res);
      return { results: extracted.map((item, i) => ({ ...item, position: pagination.start + i + 1 })) };
   } catch (error: any) {
      let msg = error?.message || 'Unknown Unbrowse error';
      if (/fetch failed|ECONNREFUSED|network|timeout|aborted/i.test(msg)) {
         msg = `Could not reach the Unbrowse node (${msg}). Start it with \`unbrowse start\` and check the node URL.`;
      }
      console.log('[ERROR] Unbrowse page', pagination.page, 'for keyword:', keyword.keyword, msg);
      return { results: [], error: msg };
   }
};

/**
 * Build a 100-position result array: fetched positions keep their data, unscraped positions are marked skipped.
 */
const buildFullResults = (scrapedResults: SearchResult[], totalPositions: number = TOTAL_PAGES * PAGE_SIZE): KeywordLastResult[] => {
   const scrapedByPos = new Map(scrapedResults.map((r) => [r.position, r]));
   const full: KeywordLastResult[] = [];
   for (let i = 1; i <= totalPositions; i += 1) {
      const found = scrapedByPos.get(i);
      full.push(found ? { position: i, url: found.url, title: found.title } : { position: i, url: '', title: '', skipped: true });
   }
   return full;
};

/**
 * Resolve effective scrape strategy from domain-level overrides or global settings.
 */
const resolveStrategy = (
   settings: SettingsType,
   domainSettings?: Partial<DomainType>,
): { strategy: ScrapeStrategy, paginationLimit: number, smartFullFallback: boolean } => {
   const domainStrategy = domainSettings?.scrape_strategy;
   if (!domainStrategy) {
      return {
         strategy: (settings.scrape_strategy || 'basic') as ScrapeStrategy,
         paginationLimit: settings.scrape_pagination_limit || 5,
         smartFullFallback: settings.scrape_smart_full_fallback || false,
      };
   }
   return {
      strategy: domainStrategy as ScrapeStrategy,
      paginationLimit: domainSettings?.scrape_pagination_limit || settings.scrape_pagination_limit || 5,
      smartFullFallback: domainSettings?.scrape_smart_full_fallback || settings.scrape_smart_full_fallback || false,
   };
};

/**
 * Fetch Google Search results via Unbrowse using the configured strategy (Basic, Custom, Smart).
 */
export const scrapeKeywordWithStrategy = async (
   keyword: KeywordType,
   settings: SettingsType,
   domainSettings?: Partial<DomainType>,
): Promise<RefreshResult> => {
   const errorResult: RefreshResult = {
      ID: keyword.ID,
      keyword: keyword.keyword,
      position: keyword.position,
      url: keyword.url,
      result: keyword.lastResult,
      error: true,
   };

   const { strategy, paginationLimit, smartFullFallback } = resolveStrategy(settings, domainSettings);
   const subdomainMatching = domainSettings?.subdomain_matching || '';
   let pagesToScrape: number[];

   if (strategy === 'custom') {
      const limit = Math.max(1, Math.min(paginationLimit, TOTAL_PAGES));
      pagesToScrape = Array.from({ length: limit }, (_, i) => i + 1);
   } else if (strategy === 'smart') {
      const lastPos = keyword.position;
      if (lastPos === 0) {
         pagesToScrape = [1];
      } else {
         const lastPage = Math.ceil(lastPos / PAGE_SIZE);
         const neighbors = [lastPage - 1, lastPage, lastPage + 1].filter((p) => p >= 1 && p <= TOTAL_PAGES);
         pagesToScrape = [...new Set(neighbors)];
      }
   } else {
      pagesToScrape = [1];
   }

   const allScrapedResults: SearchResult[] = [];
   let pageErrors = 0;
   let lastPageError = '';
   let totalPagesAttempted = pagesToScrape.length;
   for (const pageNum of pagesToScrape) {
      const pagination: ScraperPagination = { start: (pageNum - 1) * PAGE_SIZE, num: PAGE_SIZE, page: pageNum };
      // eslint-disable-next-line no-await-in-loop
      const pageResult = await scrapeSinglePage(keyword, settings, pagination);
      if (pageResult.error) {
         pageErrors += 1;
         lastPageError = pageResult.error;
      }
      if (pageResult.results.length > 0) { allScrapedResults.push(...pageResult.results); }
   }

   if (strategy === 'smart' && smartFullFallback) {
      const serpCheck = allScrapedResults.length > 0
         ? getSerp(keyword.domain, allScrapedResults, subdomainMatching) : { position: 0, url: '' };
      if (serpCheck.position === 0) {
         const alreadyScraped = new Set(pagesToScrape);
         const remainingPages = Array.from({ length: TOTAL_PAGES }, (_, i) => i + 1).filter((p) => !alreadyScraped.has(p));
         for (const pageNum of remainingPages) {
            const pagination: ScraperPagination = { start: (pageNum - 1) * PAGE_SIZE, num: PAGE_SIZE, page: pageNum };
            // eslint-disable-next-line no-await-in-loop
            const pageResult = await scrapeSinglePage(keyword, settings, pagination);
            totalPagesAttempted += 1;
            if (pageResult.error) {
               pageErrors += 1;
               lastPageError = pageResult.error;
            }
            if (pageResult.results.length > 0) {
               allScrapedResults.push(...pageResult.results);
               const earlyCheck = getSerp(keyword.domain, allScrapedResults, subdomainMatching);
               if (earlyCheck.position > 0) {
                  break;
               }
            }
         }
      }
   }

   if (allScrapedResults.length === 0) {
      const errorMsg = pageErrors > 0
         ? `Unbrowse failed on all ${pageErrors} pages for ${keyword.keyword}${lastPageError ? `: ${lastPageError}` : ''}`
         : `No search results found on any of the ${totalPagesAttempted} queried pages`;
      return { ...errorResult, error: errorMsg };
   }

   const finalSerp = getSerp(keyword.domain, allScrapedResults, subdomainMatching);

   if (finalSerp.position === 0 && pageErrors > totalPagesAttempted / 2) {
      const errorMsg = `${pageErrors}/${totalPagesAttempted} pages failed — Unbrowse too unreliable to determine position`;
      return { ...errorResult, error: errorMsg };
   }

   const fullResults = buildFullResults(allScrapedResults);
   const skippedCount = fullResults.filter((r) => r.skipped).length;

   console.log('[SERP]:', keyword.keyword, finalSerp.position, finalSerp.url, `(strategy: ${strategy}), Skipped ${skippedCount}`);
   return {
      ID: keyword.ID,
      keyword: keyword.keyword,
      position: finalSerp.position,
      url: finalSerp.url,
      result: fullResults,
      error: false,
   };
};

/**
 * Fetch first page of Google Search results via Unbrowse (used by live keyword preview).
 */
export const scrapeKeywordFromGoogle = async (
   keyword: KeywordType,
   settings: SettingsType,
   subdomainMatching?: string,
): Promise<RefreshResult> => {
   const refreshedResults: RefreshResult = {
      ID: keyword.ID,
      keyword: keyword.keyword,
      position: keyword.position,
      url: keyword.url,
      result: keyword.lastResult,
      error: true,
   };
   const pagination: ScraperPagination = { start: 0, num: PAGE_SIZE, page: 1 };
   const client = getScraperClient(keyword, settings, pagination);
   if (!client) { return false; }

   try {
      const full = await client;
      const extracted = extractUnbrowseSerp(full);
      const serp = getSerp(keyword.domain, extracted, subdomainMatching);
      console.log('[SERP]: ', keyword.keyword, serp.position, serp.url);
      return {
         ID: keyword.ID,
         keyword: keyword.keyword,
         position: serp.position,
         url: serp.url,
         result: extracted,
         error: false,
      };
   } catch (error: any) {
      refreshedResults.error = error?.message || 'Unknown Unbrowse Error';
      console.log('[ERROR] Unbrowse Keyword : ', keyword.keyword, refreshedResults.error);
      return refreshedResults;
   }
};

/**
 * Find the domain's position from the extracted search result.
 */
export const getSerp = (domainURL: string, result: SearchResult[], subdomainMatching?: string): SERPObject => {
   if (result.length === 0 || !domainURL) { return { position: 0, url: '' }; }
   const URLToFind = new URL(domainURL.includes('https://') ? domainURL : `https://${domainURL}`);
   const isURL = URLToFind.pathname !== '/';
   const stripWww = (hostname: string) => hostname.replace(/^www\./, '');
   const baseDomain = stripWww(URLToFind.hostname);

   const allowedHostnames = new Set<string>([baseDomain]);
   let matchAllSubdomains = false;
   if (subdomainMatching) {
      const subs = subdomainMatching.split(',').map((s) => s.trim()).filter(Boolean);
      for (const sub of subs) {
         if (sub === '*') {
            matchAllSubdomains = true;
         } else {
            allowedHostnames.add(`${sub}.${baseDomain}`);
         }
      }
   }

   const foundItem = result.find((item) => {
      if (!item.url) { return false; }
      const itemURL = new URL(item.url.includes('https://') ? item.url : `https://${item.url}`);
      const itemHost = stripWww(itemURL.hostname);
      if (isURL && `${baseDomain}${URLToFind.pathname}/` === itemHost + itemURL.pathname) {
         return true;
      }
      if (allowedHostnames.has(itemHost)) { return true; }
      if (matchAllSubdomains && (itemHost === baseDomain || itemHost.endsWith(`.${baseDomain}`))) { return true; }
      return false;
   });
   return { position: foundItem ? foundItem.position : 0, url: foundItem && foundItem.url ? foundItem.url : '' };
};

export const retryScrape = async (keywordID: number): Promise<void> => {
   if (!keywordID && !Number.isInteger(keywordID)) { return; }
   let currentQueue: number[] = [];

   const filePath = `${process.cwd()}/data/failed_queue.json`;
   const currentQueueRaw = await readFile(filePath, { encoding: 'utf-8' }).catch((err) => { console.log(err); return '[]'; });
   try {
      currentQueue = currentQueueRaw ? JSON.parse(currentQueueRaw) : [];
   } catch (e) {
      console.log('[WARN] Corrupt failed_queue.json, resetting queue.', e);
      currentQueue = [];
   }

   if (!currentQueue.includes(keywordID)) {
      currentQueue.push(Math.abs(keywordID));
   }

   await writeFile(filePath, JSON.stringify(currentQueue), { encoding: 'utf-8' }).catch((err) => { console.log(err); return '[]'; });
};

export const removeFromRetryQueue = async (keywordID: number): Promise<void> => {
   if (!keywordID && !Number.isInteger(keywordID)) { return; }
   let currentQueue: number[] = [];

   const filePath = `${process.cwd()}/data/failed_queue.json`;
   const currentQueueRaw = await readFile(filePath, { encoding: 'utf-8' }).catch((err) => { console.log(err); return '[]'; });
   try {
      currentQueue = currentQueueRaw ? JSON.parse(currentQueueRaw) : [];
   } catch (e) {
      console.log('[WARN] Corrupt failed_queue.json, resetting queue.', e);
      currentQueue = [];
   }
   currentQueue = currentQueue.filter((item) => item !== Math.abs(keywordID));

   await writeFile(filePath, JSON.stringify(currentQueue), { encoding: 'utf-8' }).catch((err) => { console.log(err); return '[]'; });
};
