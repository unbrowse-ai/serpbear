import React from 'react';
import { useClearFailedQueue } from '../../services/settings';
import Icon from '../common/Icon';
import SelectField, { SelectionOption } from '../common/SelectField';
import ToggleField from '../common/ToggleField';

type ScraperSettingsProps = {
   settings: SettingsType,
   settingsError: null | {
      type: string,
      msg: string
   },
   updateSettings: Function,
}

const ScraperSettings = ({ settings, updateSettings }: ScraperSettingsProps) => {
   const { mutate: clearFailedMutate, isLoading: clearingQueue } = useClearFailedQueue(() => {});

   const scrapingOptions: SelectionOption[] = [
      { label: 'Daily', value: 'daily' },
      { label: 'Every Other Day', value: 'other_day' },
      { label: 'Weekly', value: 'weekly' },
      { label: 'Monthly', value: 'monthly' },
      { label: 'Never', value: 'never' },
   ];
   const delayOptions: SelectionOption[] = [
      { label: 'No Delay', value: '0' },
      { label: '5 Seconds', value: '5000' },
      { label: '10 Seconds', value: '10000' },
      { label: '30 Seconds', value: '30000' },
      { label: '1 Minutes', value: '60000' },
      { label: '2 Minutes', value: '120000' },
      { label: '5 Minutes', value: '300000' },
      { label: '10 Minutes', value: '600000' },
      { label: '15 Minutes', value: '900000' },
      { label: '30 Minutes', value: '1800000' },
   ];
   const strategyOptions: SelectionOption[] = [
      { label: 'Basic (First page only — 10 results)', value: 'basic' },
      { label: 'Custom (Set number of pages)', value: 'custom' },
      { label: 'Smart (Based on last known position)', value: 'smart' },
   ];
   const paginationLimitOptions: SelectionOption[] = Array.from({ length: 10 }, (_, i) => (
      { label: `${i + 1} Page${i > 0 ? 's' : ''}`, value: String(i + 1) }
   ));
   const labelStyle = 'mb-2 font-semibold inline-block text-sm text-gray-700 capitalize';

   return (
      <div>
         <div className='settings__content styled-scrollbar p-6 text-sm'>
            <div className="settings__section__input mb-5">
               <label className={labelStyle}>SERP Engine</label>
               <div className="w-full p-2 border border-gray-200 rounded bg-gray-50 text-xs font-medium text-gray-800">
                  Unbrowse (free, local)
               </div>
            </div>
            <div className="settings__section__input mb-5">
               <label className={labelStyle}>Unbrowse node URL</label>
               <input
                  className="w-full p-2 border border-gray-200 rounded mb-1 text-xs focus:outline-none focus:border-blue-200"
                  value={settings.unbrowse_url || ''}
                  placeholder="http://127.0.0.1:7788"
                  onChange={(event) => updateSettings('unbrowse_url', event.target.value)}
               />
               <small className="text-gray-500 pt-2 block">
                  No paid scraper API key required. Leave blank to use UNBROWSE_NODE, UNBROWSE_URL, or http://127.0.0.1:7788.
                  Set UNBROWSE_AGENT_TOKEN for mutual proof and signed requests.
               </small>
            </div>
            <div className="settings__section__input mb-5">
               <SelectField
                  label='Scraping Frequency'
                  multiple={false}
                  selected={[settings?.scrape_interval || 'daily']}
                  options={scrapingOptions}
                  defaultLabel={'Notification Settings'}
                  updateField={(updated: string[]) => updated[0] && updateSettings('scrape_interval', updated[0])}
                  rounded='rounded'
                  maxHeight={48}
                  minWidth={220}
               />
               <small className='text-gray-500 pt-2 block'>This option requires Server/Docker Instance Restart to take Effect.</small>
            </div>
            <div className="settings__section__input mb-5">
               <SelectField
                  label='keyword Scrape Delay'
                  multiple={false}
                  selected={[settings?.scrape_delay || '0']}
                  options={delayOptions}
                  defaultLabel={'Delay Settings'}
                  updateField={(updated: string[]) => updated[0] && updateSettings('scrape_delay', updated[0])}
                  rounded='rounded'
                  maxHeight={48}
                  minWidth={220}
               />
               <small className='text-gray-500 pt-2 block'>This option requires Server/Docker Instance Restart to take Effect.</small>
            </div>
            <div className="settings__section__input mb-5">
               <ToggleField
                  label='Auto Retry Failed Keyword Scrape'
                  value={!!settings?.scrape_retry}
                  onChange={(val) => updateSettings('scrape_retry', val)}
               />
            </div>
            <div className="settings__section__select mb-5">
               <SelectField
                  label='Scrape Strategy'
                  options={strategyOptions}
                  selected={[settings?.scrape_strategy || 'basic']}
                  defaultLabel="Select Strategy"
                  updateField={(updated: string[]) => updated[0] && updateSettings('scrape_strategy', updated[0])}
                  multiple={false}
                  rounded={'rounded'}
                  minWidth={220}
               />
               <small className='text-gray-500 pt-2 block'>
                  {(!settings.scrape_strategy || settings.scrape_strategy === 'basic')
                     && 'Query only the first page (10 results). Fastest.'}
                  {settings.scrape_strategy === 'custom' && 'Query a fixed number of pages per keyword on every refresh.'}
                  {settings.scrape_strategy === 'smart' && 'Query the page where the keyword was last seen, plus its neighbors.'}
               </small>
            </div>
            {settings.scrape_strategy === 'custom' && (
               <div className="settings__section__select mb-5">
                  <SelectField
                     label='Number of Pages to Scrape'
                     options={paginationLimitOptions}
                     selected={[String(settings?.scrape_pagination_limit || 5)]}
                     defaultLabel="Select Page Count"
                     updateField={(updated: string[]) => updated[0] && updateSettings('scrape_pagination_limit', parseInt(updated[0], 10))}
                     multiple={false}
                     rounded={'rounded'}
                     minWidth={220}
                  />
                  <small className='text-gray-500 pt-2 block'>Each page returns up to 10 results. 5 pages = top 50 results checked.</small>
               </div>
            )}
            {settings.scrape_strategy === 'smart' && (
               <div className="settings__section__input mb-5">
                  <ToggleField
                     label='Full Fallback: Scrape all pages if not found on nearby pages'
                     value={!!settings?.scrape_smart_full_fallback}
                     onChange={(val) => updateSettings('scrape_smart_full_fallback', val)}
                  />
                  <small className='text-gray-500 pt-2 block'>
                     When enabled, all 10 pages will be queried if the keyword is not found near its last known position.
                  </small>
               </div>
            )}
            {settings?.scrape_retry && (settings.failed_queue?.length || 0) > 0 && (
               <div className="settings__section__input mb-5">
                  <label className={labelStyle}>Clear Failed Retry Queue</label>
                  <button
                     onClick={() => clearFailedMutate()}
                     className='py-3 px-5 w-full rounded cursor-pointer bg-gray-100 text-gray-800 font-semibold text-sm hover:bg-gray-200'>
                     {clearingQueue && <Icon type="loading" size={14} />} Clear Failed Queue
                     ({settings.failed_queue?.length || 0} Keywords)
                  </button>
               </div>
            )}
         </div>
      </div>
   );
};

export default ScraperSettings;
