import { performance } from 'perf_hooks';
import { setTimeout as sleep } from 'timers/promises';
import { RefreshResult, removeFromRetryQueue, retryScrape, scrapeKeywordWithStrategy } from './scraper';
import parseKeywords from './parseKeywords';
import Keyword from '../database/models/keyword';

/**
 * Refreshes keyword positions by querying the local Unbrowse node.
 * @param {Keyword[]} rawKeyword - Keywords to refresh
 * @param {SettingsType} settings - App Settings containing the Unbrowse node config
 * @param {DomainType[]} domains - Optional domain list for per-domain strategy overrides
 * @returns {Promise<KeywordType[]>}
 */
const refreshAndUpdateKeywords = async (
   rawKeyword: Keyword[],
   settings: SettingsType,
   domains?: DomainType[],
): Promise<KeywordType[]> => {
   const keywords: KeywordType[] = rawKeyword.map((el) => el.get({ plain: true }));
   if (!rawKeyword || rawKeyword.length === 0) { return []; }
   const start = performance.now();
   const updatedKeywords: KeywordType[] = [];

   for (const keyword of rawKeyword) {
      console.log('START SCRAPE: ', keyword.keyword);
      const keywordPlain = keyword.get({ plain: true }) as KeywordType;
      const domainSettings = domains?.find((d) => d.domain === keywordPlain.domain);
      // eslint-disable-next-line no-await-in-loop
      const updatedKeyword = await refreshAndUpdateKeyword(keyword, settings, domainSettings);
      updatedKeywords.push(updatedKeyword);
      if (keywords.length > 0 && settings.scrape_delay && settings.scrape_delay !== '0' && settings.scrape_delay !== 'none') {
         const delayMs = parseInt(settings.scrape_delay, 10);
         if (delayMs > 0) {
            // eslint-disable-next-line no-await-in-loop
            await sleep(delayMs);
         }
      }
   }

   const end = performance.now();
   console.log(`time taken: ${end - start}ms`);
   return updatedKeywords;
};

/**
 * Fetch SERP for a given keyword through Unbrowse and update the position in DB.
 */
const refreshAndUpdateKeyword = async (
   keyword: Keyword,
   settings: SettingsType,
   domainSettings?: DomainType,
): Promise<KeywordType> => {
   const currentKeyword = keyword.get({ plain: true });
   const refreshedKeywordData = await scrapeKeywordWithStrategy(currentKeyword, settings, domainSettings);
   const updatedKeyword = refreshedKeywordData ? await updateKeywordPosition(keyword, refreshedKeywordData, settings) : currentKeyword;
   return updatedKeyword;
};

/**
 * Processes the Unbrowse SERP result for the given keyword and updates position history in DB.
 */
export const updateKeywordPosition = async (
   keywordRaw: Keyword,
   updatedKeyword: RefreshResult,
   settings: SettingsType,
): Promise<KeywordType> => {
   const keywordParsed = parseKeywords([keywordRaw.get({ plain: true })]);
   const keyword = keywordParsed[0];
   let updated = keyword;

   if (updatedKeyword && keyword) {
      const newPos = updatedKeyword.position;
      const { history } = keyword;
      const theDate = new Date();
      const dateKey = `${theDate.getFullYear()}-${theDate.getMonth() + 1}-${theDate.getDate()}`;
      history[dateKey] = newPos;

      const updatedVal = {
         position: newPos,
         updating: false,
         url: updatedKeyword.url,
         lastResult: updatedKeyword.result,
         history,
         lastUpdated: updatedKeyword.error ? keyword.lastUpdated : theDate.toJSON(),
         lastUpdateError: updatedKeyword.error
            ? JSON.stringify({ date: theDate.toJSON(), error: `${updatedKeyword.error}`, scraper: 'unbrowse' })
            : 'false',
      };

      if (updatedKeyword.error && settings?.scrape_retry) {
         await retryScrape(keyword.ID);
      } else {
         await removeFromRetryQueue(keyword.ID);
      }

      try {
         await keywordRaw.update({
            ...updatedVal,
            lastResult: Array.isArray(updatedKeyword.result) ? JSON.stringify(updatedKeyword.result) : updatedKeyword.result,
            history: JSON.stringify(history),
         });
         console.log('[SUCCESS] Updating the Keyword: ', keyword.keyword);
         updated = { ...keyword, ...updatedVal, lastUpdateError: JSON.parse(updatedVal.lastUpdateError) };
      } catch (error) {
         console.log('[ERROR] Updating SERP for Keyword', keyword.keyword, error);
      }
   }

   return updated;
};

export default refreshAndUpdateKeywords;
