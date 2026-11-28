import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UndiciPinnedHttpTransport, type HttpTransportResponse } from '@watchrail/check-engine';
import { type StatusPageDomainRepository, type StatusPageDomainRecord } from '@watchrail/db';
import { type AppConfig } from '../../config/config.js';
import { StatusDomainsService } from './status-domains.service.js';
import { verifyStatusDomainDns } from './status-domain-dns.js';
vi.mock('./status-domain-dns.js', () => ({ verifyStatusDomainDns: vi.fn() }));
vi.mock('@watchrail/check-engine', async (load) => ({
  ...(await load<Record<string, unknown>>()),
  resolveSafeHttpTarget: vi.fn((url: string) => Promise.resolve({ url: new URL(url) })),
}));
const token = 'internal-proof-key';
const row = {
  id: 'binding-id',
  statusPageId: 'page-id',
  hostname: 'status.example.com',
  verificationToken: 'dns-token',
  verifiedAt: new Date(),
  routingVerifiedAt: new Date(),
} as StatusPageDomainRecord;
function setup() {
  vi.stubEnv('STATUS_DOMAIN_CNAME_TARGET', 'status.watchrail.dev');
  const repo = {
    claimCheck: vi.fn().mockResolvedValue(row),
    recordCheck: vi.fn().mockResolvedValue(row),
    recordHttps: vi.fn(),
    find: vi.fn().mockResolvedValue(row),
    resolve: vi.fn().mockResolvedValue(null),
  };
  vi.mocked(verifyStatusDomainDns).mockResolvedValue({
    ownership: true,
    routing: true,
    error: null,
  });
  const service = new StatusDomainsService(
    repo as unknown as StatusPageDomainRepository,
    { publicStatusPageInternalToken: token } as AppConfig,
  );
  return { repo, service };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
describe('HTTPS readiness authorization', () => {
  it('uses certificate-valid pinned HTTPS with no redirects and requires a binding-specific signed response', async () => {
    const { service, repo } = setup();
    const execute = vi
      .spyOn(UndiciPinnedHttpTransport.prototype, 'request')
      .mockImplementation((input) => {
        expect(input.target.url.href).toBe('https://status.example.com/');
        const challenge = input.headers![0]!.value;
        const proof = createHmac('sha256', token)
          .update(`status-domain:binding-id:page-id:${challenge}`)
          .digest('hex');
        return Promise.resolve({
          statusCode: 200,
          location: null,
          headers: [{ name: 'content-type', values: ['text/html; charset=utf-8'] }],
          captureEncodedBody: (_limit, mode) => {
            expect(mode).toBe('prefix');
            return Promise.resolve(Buffer.from(`<main data-watchrail-domain-proof="${proof}">`));
          },
          discardBody: vi.fn(),
        } satisfies HttpTransportResponse);
      });
    await service.verify('org', 'page');
    expect(execute).toHaveBeenCalledOnce();
    expect(repo.recordHttps).toHaveBeenCalledWith(row, true);
  });
  it.each([200, 302, 500])(
    'does not accept an unsigned/wrong page even with HTTP %s',
    async (statusCode) => {
      const { service, repo } = setup();
      vi.spyOn(UndiciPinnedHttpTransport.prototype, 'request').mockResolvedValue({
        statusCode,
        location: null,
        headers: [
          { name: 'content-type', values: ['text/html'] },
          { name: 'x-watchrail-domain-proof', values: ['untrusted'] },
        ],
        captureEncodedBody: () => Promise.resolve(Buffer.from('<main>Different page</main>')),
        discardBody: vi.fn(),
      });
      await service.verify('org', 'page');
      expect(repo.recordHttps).toHaveBeenCalledWith(row, false);
    },
  );
  it('keeps TLS/network failures pending', async () => {
    const { service, repo } = setup();
    vi.spyOn(UndiciPinnedHttpTransport.prototype, 'request').mockRejectedValue(
      new Error('certificate expired'),
    );
    await service.verify('org', 'page');
    expect(repo.recordHttps).toHaveBeenCalledWith(row, false);
  });
  it('never probes HTTPS without both ownership and routing evidence', async () => {
    const { service, repo } = setup();
    vi.mocked(verifyStatusDomainDns).mockResolvedValue({
      ownership: false,
      routing: true,
      error: 'OWNERSHIP_NOT_VERIFIED',
    });
    const execute = vi.spyOn(UndiciPinnedHttpTransport.prototype, 'request');
    await service.verify('org', 'page');
    expect(execute).not.toHaveBeenCalled();
    expect(repo.recordHttps).not.toHaveBeenCalled();
  });
  it('does not probe a binding removed while DNS verification was running', async () => {
    const { service, repo } = setup();
    repo.recordCheck.mockResolvedValue(null);
    const execute = vi.spyOn(UndiciPinnedHttpTransport.prototype, 'request');
    await service.verify('org', 'page');
    expect(execute).not.toHaveBeenCalled();
  });
  it('keeps a competing claim pending when another page is HTTPS ready', async () => {
    const { service, repo } = setup();
    repo.resolve.mockResolvedValue({ id: 'other-binding', pageId: 'other-page', httpsReady: true });
    expect((await service.find('org', 'page')).httpsReady).toBe(false);
  });
  it('skips the HTTPS check when ownership promotion is blocked', async () => {
    const { service, repo } = setup();
    repo.recordCheck.mockResolvedValue({ ...row, verifiedAt: null, lastError: 'HOSTNAME_IN_USE' });
    const execute = vi.spyOn(UndiciPinnedHttpTransport.prototype, 'request');
    await service.verify('org', 'page');
    expect(execute).not.toHaveBeenCalled();
  });
});
