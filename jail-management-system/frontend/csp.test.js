import { describe, expect, test } from 'vitest';
import { contentSecurityPolicy, cspPlugin } from './csp.js';

const directives = (policy) =>
  Object.fromEntries(policy.split('; ').map((d) => {
    const [name, ...sources] = d.split(' ');
    return [name, sources];
  }));

describe('contentSecurityPolicy', () => {
  test('runs only the app\'s own scripts and Google sign-in, never inline ones', () => {
    const csp = directives(contentSecurityPolicy('https://api.example.com/'));
    expect(csp['script-src']).toEqual(["'self'", 'https://accounts.google.com/gsi/client']);
    expect(csp['script-src']).not.toContain("'unsafe-inline'");
    expect(csp['script-src']).not.toContain("'unsafe-eval'");
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
  });

  test('lets the page call the API by its origin, and Google', () => {
    const csp = directives(contentSecurityPolicy('https://api.example.com:8443/some/path'));
    expect(csp['connect-src']).toEqual(["'self'", 'https://api.example.com:8443', 'https://accounts.google.com/gsi/']);
  });

  test('leaves out an API address that is not a URL', () => {
    const csp = directives(contentSecurityPolicy('not a url'));
    expect(csp['connect-src']).toEqual(["'self'", 'https://accounts.google.com/gsi/']);
  });

  test('the plugin adds it to the built page only', () => {
    const plugin = cspPlugin('http://localhost:5000');
    expect(plugin.apply).toBe('build');
    const [tag] = plugin.transformIndexHtml();
    expect(tag.attrs['http-equiv']).toBe('Content-Security-Policy');
    expect(tag.attrs.content).toContain('connect-src \'self\' http://localhost:5000');
    expect(tag.injectTo).toBe('head-prepend');
  });
});
