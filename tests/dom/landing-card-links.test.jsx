import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import LandingPageContent from '../../ui/src/components/LandingPageContent.jsx';
import { trackEvent } from '../../ui/src/utils/analytics.js';

// The real homepage, three card renderers, local marketing data, MUI, i18next
// and router execute. Unrelated diagrams/deferred sections and blog prose have
// explicit boundaries; no source JSX or card implementation is copied here.
vi.mock('../../ui/src/components/diagrams', () => ({
  UnifiedIdentityFlowDiagram: () => null,
  StandardsStackDiagram: () => null,
  InteractiveProtocolMap: () => null,
  DeploymentModelDiagram: () => null,
}));
vi.mock('../../ui/src/components/landing/ProductCapabilitiesSection.jsx', () => ({ default: () => null }));
vi.mock('../../ui/src/components/landing/DeploymentModelsSection.jsx', () => ({ default: () => null }));
vi.mock('../../ui/src/components/landing/ProofLabSection.jsx', () => ({ default: () => null }));
vi.mock('../../ui/src/components/landing/EndUserExperienceSection.jsx', () => ({ default: () => null }));
vi.mock('@elevenid/marty-blog', () => ({
  BLOG_POSTS: [
    'deploy-age-verification', 'deploy-enterprise-access',
    'deploy-airline-boarding', 'deploy-membership-credentials',
  ].map((slug) => ({
    slug, title: 'Fixture ' + slug, summary: 'Fixture article summary.',
    // Keep unrelated latest-article cards outside this regression.
    date: '9999-01-01',
  })),
  BLOG_AUTHORS: {},
  BLOG_ROADMAP: [],
  AUTHOR_AVATAR_PROMPTS: {},
  GUIDE_CHAPTERS: [],
  GUIDE_ARTICLES_BY_CHAPTER: {},
}));
vi.mock('../../ui/src/utils/analytics.js', () => ({ trackEvent: vi.fn() }));

const expectedCards = [
  ['Start Verifying Credentials', '/verify'],
  ['Issue a Credential', '/product#issuance-api'],
  ['Explore Agent Identity', '/ai'],
  ['Read API Docs', '/docs'],
  ['Read the retail guide', '/blog/deploy-age-verification'],
  ['Read the enterprise guide', '/blog/deploy-enterprise-access'],
  ['Read the travel guide', '/blog/deploy-airline-boarding'],
  ['Read the ecosystem guide', '/blog/deploy-membership-credentials'],
  ['Explore Solutions', '/solutions'],
  ['View Architecture', '/architecture'],
  ['Read Developer Docs', '/developers'],
];
const theme = createTheme();
const originalTitle = document.title;
let i18n;
function CurrentRoute() {
  const location = useLocation();
  return <output data-testid="landing-card-route">{location.pathname + location.search + location.hash}</output>;
}
beforeEach(async () => {
  delete window.__MARTY_RUNTIME_CONFIG__;
  window.history.replaceState(null, '', '/');
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected request in the homepage card regression'); }));
  i18n = createInstance();
  await i18n.use(initReactI18next).init({
    lng: 'en', fallbackLng: 'en', ns: ['common', 'marketing'], defaultNS: 'common',
    resources: { en: { common: {}, marketing: {} } },
    react: { useSuspense: false }, interpolation: { escapeValue: false },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.__MARTY_RUNTIME_CONFIG__;
  window.history.replaceState(null, '', '/product');
  document.title = originalTitle;
  document.head.querySelectorAll(
    'meta[name="description"],meta[name="keywords"],meta[property^="og:"],meta[name^="twitter:"],link[rel="canonical"],script[data-seo-jsonld="true"]',
  ).forEach((element) => element.remove());
});

it('keeps all eleven homepage cards as single keyboard links and retains inner-label navigation', async () => {
  await act(async () => {
    render(<ThemeProvider theme={theme}><I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/']}><LandingPageContent /><CurrentRoute /></MemoryRouter>
    </I18nextProvider></ThemeProvider>);
  });

  const links = [];
  const violations = [];
  for (const [label, destination] of expectedCards) {
    const link = screen.getByText(label).closest('a.MuiCardActionArea-root');
    expect(link, label).not.toBeNull();
    expect(link.getAttribute('href'), label).toBe(destination);
    expect(link.tabIndex, label).toBe(0);
    links.push(link);
    const nested = link.querySelector('button,[role="button"],a,input,select,textarea,[contenteditable="true"]');
    const extraStops = [...link.querySelectorAll('*')].filter((element) => element.tabIndex >= 0);
    if (nested || extraStops.length) violations.push({
      label,
      nestedControl: nested ? nested.tagName + ':' + (nested.getAttribute('role') || '') : null,
      extraStops: extraStops.map((element) => element.tagName + ':' + element.textContent.trim()),
    });
  }
  expect(new Set(links).size).toBe(11);
  expect(violations).toEqual([]);

  // This internal quick-start card keeps its existing outer Link and handler.
  // No application-owned destination, form, or provider is activated here.
  await act(async () => { fireEvent.click(screen.getByText('Explore Agent Identity')); });
  expect(screen.getByTestId('landing-card-route').textContent).toBe('/ai');
  expect(trackEvent).toHaveBeenCalledTimes(1);
  expect(trackEvent).toHaveBeenCalledWith('landing_quick_start_selected', expect.objectContaining({
    card_id: 'agent-identity', destination_path: '/ai',
  }));
  expect(fetch).not.toHaveBeenCalled();
});


it('centers the homepage section lead-ins using MUI Typography alignment', async () => {
  await act(async () => {
    render(<ThemeProvider theme={theme}><I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/']}><LandingPageContent /><CurrentRoute /></MemoryRouter>
    </I18nextProvider></ThemeProvider>);
  });

  for (const label of [
    'Define what trust means in your workflow.',
    "So what breaks in today's identity systems?",
    "Here's how we fix it.",
  ]) {
    const text = screen.getByText(label);
    expect(text.tagName).toBe('P');
    // MUI exposes Typography alignment through its CSS variable; JSDOM does not resolve var() in text-align.
    expect(text.style.getPropertyValue('--Typography-textAlign')).toBe('center');
  }
});
