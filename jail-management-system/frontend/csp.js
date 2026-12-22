// The Content-Security-Policy of the built app, added to index.html as a
// <meta> tag so it applies wherever the app is hosted. It lets the page run
// only its own scripts and Google's sign-in button, and talk only to the API
// and Google. Any injected script (an XSS bug) is then refused by the
// browser, so it could not read the login token from localStorage.
//
// Only in `vite build`: the dev server injects inline scripts of its own.
// Google's origins are the ones its sign-in documentation lists.

const GOOGLE_GSI = 'https://accounts.google.com/gsi/';

// The origin (scheme, host, port) of `url`, or null when it is not a URL.
const originOf = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

export const contentSecurityPolicy = (apiUrl) => {
  const api = originOf(apiUrl);
  const directives = {
    'default-src': ["'self'"],
    'script-src': ["'self'", `${GOOGLE_GSI}client`],
    // Google's button adds its own stylesheet and inline styles
    'style-src': ["'self'", "'unsafe-inline'", `${GOOGLE_GSI}style`],
    'img-src': ["'self'", 'data:', 'https://*.googleusercontent.com'],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...(api ? [api] : []), GOOGLE_GSI],
    'frame-src': [GOOGLE_GSI],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
};

// Vite plugin: puts the policy at the top of <head> in the built index.html.
export const cspPlugin = (apiUrl) => ({
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(apiUrl) },
      injectTo: 'head-prepend',
    },
  ],
});
