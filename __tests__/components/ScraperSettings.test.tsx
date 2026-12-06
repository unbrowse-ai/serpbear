import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import ScraperSettings from '../../components/settings/ScraperSettings';

const baseSettings = {
   scraper_type: 'unbrowse',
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

describe('Scraper settings (Unbrowse-only)', () => {
   it('renders Unbrowse as the sole engine with node URL and no API key or proxy input', () => {
      renderSettings(baseSettings);
      expect(screen.getByText('Unbrowse (free, local)')).toBeInTheDocument();
      expect(screen.getByText('Unbrowse node URL')).toBeInTheDocument();
      expect(screen.getByPlaceholderText('http://127.0.0.1:7788')).toBeInTheDocument();
      expect(screen.queryByText('Scraper API Key or Token')).not.toBeInTheDocument();
      expect(screen.queryByText('Proxy List')).not.toBeInTheDocument();
   });
});
