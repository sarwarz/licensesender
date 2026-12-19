import { createRoot } from 'react-dom/client';
import { App } from './App';
import type { InstanceProps, SupportSession, ThemeMode } from './types';
import css from './styles.css?inline';

function readProps(el: HTMLElement): InstanceProps {
  const theme = el.dataset.theme as ThemeMode | undefined;
  return {
    view: el.dataset.view === 'open' || el.dataset.view === 'auth' ? el.dataset.view : 'manage',
    ticket: el.dataset.ticket || '',
    theme: theme === 'light' || theme === 'dark' ? theme : 'auto',
    context: el.dataset.context || '',
    created: el.dataset.created === '1',
    auth: {
      title: el.dataset.title || '',
      lead: el.dataset.lead || '',
      login: el.dataset.login || '',
      register: el.dataset.register || '',
    },
  };
}

function mount(host: HTMLElement) {
  if (host.shadowRoot || host.dataset.lsMounted) return;
  host.dataset.lsMounted = '1';

  // The Shadow DOM keeps theme CSS out (and ours in), so the app looks the same on every theme.
  // Light-DOM children (the PHP loading placeholder) stop rendering once the shadow root exists.
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = css;
  shadow.appendChild(style);

  const container = document.createElement('div');
  shadow.appendChild(container);
  createRoot(container).render(<App props={readProps(host)} host={host} />);
}

function showBootError(message: string) {
  document.querySelectorAll<HTMLElement>('.ls-support-app .ls-support-app-loading').forEach((node) => {
    node.textContent = message;
  });
}

/** open/manage mounts need a cookie-authenticated session; the auth gate does not. */
function pageNeedsSession(): boolean {
  return Array.from(document.querySelectorAll<HTMLElement>('.ls-support-app')).some(
    (el) => el.dataset.view === 'open' || el.dataset.view === 'manage',
  );
}

async function loadSession(): Promise<void> {
  const cfg = window.LSSupportApp;
  if (!cfg) return;

  const body = new FormData();
  body.append('action', 'ls_support_session');

  const response = await fetch(cfg.ajaxUrl, { method: 'POST', body, credentials: 'same-origin' });
  let json: { success?: boolean; data?: SupportSession & { message?: string } } | null = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }

  if (!json?.success || !json.data?.nonce) {
    const message =
      json?.data && typeof json.data === 'object' && 'message' in json.data && typeof json.data.message === 'string'
        ? json.data.message
        : 'Could not start a secure support session. Please reload the page.';
    throw new Error(message);
  }

  cfg.nonce = json.data.nonce;
  cfg.user = json.data.user;
  cfg.orders = Array.isArray(json.data.orders) ? json.data.orders : [];
}

async function boot() {
  if (!window.LSSupportApp) return;

  if (pageNeedsSession()) {
    try {
      await loadSession();
    } catch (error) {
      showBootError(error instanceof Error ? error.message : 'Could not start a secure support session. Please reload the page.');
      return;
    }
  }

  window.LSSupportBooted = true;
  document.querySelectorAll<HTMLElement>('.ls-support-app').forEach(mount);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    void boot();
  });
} else {
  void boot();
}
