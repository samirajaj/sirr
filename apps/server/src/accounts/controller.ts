import type { IncomingMessage, ServerResponse } from 'node:http';
import { Body, Controller, Get, Header, HttpCode, HttpException, Inject, NotFoundException,
  Post, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import { accountOrigin } from '@sirr/contracts';
import { AccountStore } from '../account-store.js';
import { access } from './access.js';
import { InvalidOtp, requireAccess, Throttled } from './credentials.js';
import { readCookie } from './sessions.js';

@Controller('accounts')
export class AccountsController {
  constructor(@Inject(AccountStore) private readonly store: AccountStore) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  async status() {
    if (!await this.store.ready()) throw new ServiceUnavailableException({ storage: 'unavailable' });
    return { storage: 'ready' };
  }

  @Post()
  @HttpCode(200)
  async operate(@Req() req: IncomingMessage, @Res({ passthrough: true }) res: ServerResponse,
    @Body() data: Record<string, unknown>) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    const origin = accountOrigin(process.env);
    if (!origin || !process.env.DATABASE_URL) throw new NotFoundException();
    try {
      const csrf = req.headers['x-sirr-csrf'];
      const contentType = req.headers['content-type']?.split(';')[0]?.trim();
      requireAccess(req.headers.origin === origin && req.headers.host === new URL(origin).host &&
        (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin'));
      if (contentType === 'application/vnd.sirr.voice+json') {
        requireAccess(Buffer.isBuffer(data) && data.byteLength <= 700_000);
        data = JSON.parse(data.toString('utf8'));
        requireAccess(data?.op === 'text' && data.action === 'voice-send');
      } else {
        requireAccess(contentType === 'application/json' && data && typeof data === 'object' && !Array.isArray(data) &&
          data.action !== 'voice-send' && Buffer.byteLength(JSON.stringify(data)) <= 32_768);
      }
      const result = await access(this.store.pool(), origin, readCookie(req.headers.cookie),
        typeof csrf === 'string' ? csrf : undefined, data);
      if (result.cookie) res.setHeader('Set-Cookie', result.cookie);
      return result.body;
    } catch (error) {
      if (error instanceof InvalidOtp) throw new HttpException({ error: 'invalid-code' }, 422);
      if (error instanceof Throttled) {
        res.setHeader('Retry-After', '60');
        throw new HttpException({ error: 'slow-down' }, 429);
      }
      // Never send provider errors, credential data or account existence to clients or logs.
      throw new HttpException({ error: 'denied' }, 403);
    }
  }
}
