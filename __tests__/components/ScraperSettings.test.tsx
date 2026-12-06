import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import ScraperSettings from '../../components/settings/ScraperSettings';

const baseSettings = {
   scraper_type: 'unbrowse',
   scaping_api: '',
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
   available_scrapers: [
      { label: 'Unbrowse (free, local)', value: 'unbrowse', requiresApiKey: false },
      { label: 'Serper.dev', value: 'serper', requiresApiKey: true },
   ],
} as SettingsType;

const renderSettings = (settings: SettingsType) => {
   const client = new QueryClient();
   return render(
      <QueryClientProvider client={client}>
         <ScraperSettings settings={settings} settingsError={null} updateSettings={() => {}} />
      </QueryClientProvider>,
   );
};

describe('Scraper settings', () => {
   it('shows the Unbrowse node URL and does not ask for an API key', () => {
      renderSettings(baseSettings);
      expect(screen.getByText('Unbrowse node URL')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('http://127.0.0.1:7788')).toBeInTheDocument();
      expect(screen.queryByText('Scraper API Key or Token')).not.toBeInTheDocument();
   });

   it('still asks for an API key when a paid scraper is selected', () => {
      renderSettings({ ...baseSettings, scraper_type: 'serper' });
      expect(screen.getByText('Scraper API Key or Token')).toBeInTheDocument();
      expect(screen.queryByText('Unbrowse node URL')).not.toBeInTheDocument();
   });
});
