import {
  DAIKIN_DAILY_LIMIT,
  DAIKIN_MANUAL_REFRESH_MINUTES,
  DAIKIN_POLL_MINUTES,
  DAIKIN_RESERVED_CALLS,
  type DaikinStateDTO,
  type DaikinUnitDTO,
  type UpdateDaikinSettingsDTO,
  type UpdateDaikinUnitDTO,
} from '@budget/shared';
import type { Prisma } from '@prisma/client';
import { AppError } from '../lib/error-handler.js';
import { isMailConfigured, sendMail } from '../lib/mailer.js';
import { prisma } from '../lib/prisma.js';
import { openSecret, sealSecret, signValue, verifySignedValue } from '../lib/secret-box.js';
import {
  authorizeUrl,
  type DaikinCallInfo,
  DaikinApiError,
  DaikinAuthError,
  daikinCredentials,
  DaikinRateLimitError,
  daikinRequest,
  type DaikinTokens,
  exchangeCode,
  refreshTokens,
  revokeToken,
} from './daikin-client.js';
import {
  applyPatch,
  buildPatches,
  type DaikinRawDevice,
  isAirConditioner,
  isUnitOnline,
  nextLeftOnState,
  shouldSendLeftOnAlert,
  toUnitDTO,
  unitPower,
} from './daikin-logic.js';
import { buildLeftOnEmail } from './daikin-mail.js';

const MINUTE = 60_000;
const CHECK_INTERVAL_MS = MINUTE;
const STATE_PURPOSE = 'daikin-oauth';
const STATE_TTL_MS = 15 * MINUTE;
/** With few calls left, scheduled reads try again only once the count is this old */
const LOW_BUDGET_RETRY_MS = 60 * MINUTE;

type AccountRow = Prisma.DaikinAccountGetPayload<{ include: { units: true; user: { select: { email: true } } } }>;
type BareAccount = Prisma.DaikinAccountGetPayload<object>;

const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
export const daikinRedirectUri = (apiBase: string) => `${apiBase}/daikin/callback`;
export const daikinReturnUrl = (result: 'connected' | 'error', reason?: string) =>
  `${frontendUrl()}/casa?daikin=${result}${reason ? `&motivo=${encodeURIComponent(reason)}` : ''}`;

/** What went wrong, for the page, in Italian */
function describeError(error: unknown): string {
  if (error instanceof DaikinRateLimitError) {
    return 'Daikin ha raggiunto il limite di richieste giornaliere: riprovo più tardi.';
  }
  if (error instanceof DaikinAuthError) return 'Daikin non accetta più l’accesso salvato: ricollega l’account.';
  if (error instanceof DaikinApiError) {
    if (error.status === 0) return error.message;
    if (error.status >= 500) return `Il cloud Daikin non risponde (errore ${error.status}). Riprovo al prossimo giro.`;
    return `Daikin ha rifiutato la richiesta (errore ${error.status}).`;
  }
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return 'Il cloud Daikin non ha risposto in tempo. Riprovo al prossimo giro.';
  }
  return 'Non riesco a contattare il cloud Daikin.';
}

class DaikinService {
  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  /** One read or command at a time per account, so tokens and counters stay consistent */
  private busy = new Map<string, Promise<unknown>>();

  // --- Background reads -------------------------------------------------------

  startPoller(): void {
    if (!daikinCredentials()) return;
    this.timer ??= setInterval(() => void this.pollDue(), CHECK_INTERVAL_MS);
  }

  stopPoller(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async pollDue(now = new Date()): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const due = await prisma.daikinAccount.findMany({
        where: {
          needsReconnect: false,
          OR: [{ lastAttemptAt: null }, { lastAttemptAt: { lt: new Date(now.getTime() - DAIKIN_POLL_MINUTES * MINUTE) } }],
          AND: [{ OR: [{ blockedUntil: null }, { blockedUntil: { lt: now } }] }],
        },
      });
      for (const account of due) {
        const lowBudget =
          account.callsLeftToday !== null &&
          account.callsLeftToday < DAIKIN_RESERVED_CALLS &&
          account.callsCountedAt !== null &&
          now.getTime() - account.callsCountedAt.getTime() < LOW_BUDGET_RETRY_MS;
        if (lowBudget) continue;
        await this.read(account.id).catch((error) => console.error('Daikin read failed:', error));
      }
    } catch (error) {
      console.error('Daikin poll failed:', error);
    } finally {
      this.polling = false;
    }
  }

  private serialize<T>(accountId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.busy.get(accountId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(task);
    this.busy.set(accountId, next);
    void next.finally(() => {
      if (this.busy.get(accountId) === next) this.busy.delete(accountId);
    }).catch(() => undefined);
    return next;
  }

  // --- Tokens -----------------------------------------------------------------

  private async saveTokens(accountId: string, tokens: DaikinTokens): Promise<void> {
    await prisma.daikinAccount.update({
      where: { id: accountId },
      data: {
        accessToken: sealSecret(tokens.accessToken),
        refreshToken: sealSecret(tokens.refreshToken),
        tokenExpiresAt: tokens.expiresAt,
        needsReconnect: false,
      },
    });
  }

  private async refresh(account: BareAccount): Promise<string> {
    try {
      const tokens = await refreshTokens(openSecret(account.refreshToken));
      await this.saveTokens(account.id, tokens);
      return tokens.accessToken;
    } catch (error) {
      if (error instanceof DaikinAuthError) {
        await prisma.daikinAccount.update({
          where: { id: account.id },
          data: { needsReconnect: true, lastError: describeError(error) },
        });
      }
      throw error;
    }
  }

  /** Runs one API call with a valid token; a 401 gets one refresh and one retry */
  private async call<T>(
    accountId: string,
    path: string,
    init?: { method: 'PATCH'; body: unknown }
  ): Promise<{ data: T | null; info: DaikinCallInfo }> {
    const account = await prisma.daikinAccount.findUniqueOrThrow({ where: { id: accountId } });
    const fresh = account.tokenExpiresAt.getTime() > Date.now() + MINUTE;
    const token = fresh ? openSecret(account.accessToken) : await this.refresh(account);
    const run = async (accessToken: string) => {
      try {
        const result = await daikinRequest<T>(accessToken, path, init);
        await this.countCall(accountId, result.info);
        return result;
      } catch (error) {
        if (error instanceof DaikinRateLimitError) {
          await prisma.daikinAccount.update({
            where: { id: accountId },
            data: {
              blockedUntil: new Date(Date.now() + error.retryAfterSeconds * 1000),
              callsLeftToday: 0,
              callsCountedAt: new Date(),
            },
          });
        }
        throw error;
      }
    };
    try {
      return await run(token);
    } catch (error) {
      if (!(error instanceof DaikinAuthError) || !fresh) throw error;
      return run(await this.refresh(account));
    }
  }

  private async countCall(accountId: string, info: DaikinCallInfo): Promise<void> {
    if (info.remainingDay === null) return;
    await prisma.daikinAccount.update({
      where: { id: accountId },
      data: { callsLeftToday: info.remainingDay, callsCountedAt: new Date() },
    });
  }

  // --- Reading the units --------------------------------------------------------

  /** One call reads every unit of the account */
  read(accountId: string): Promise<void> {
    return this.serialize(accountId, async () => {
      const now = new Date();
      let devices: DaikinRawDevice[];
      try {
        const { data } = await this.call<unknown[]>(accountId, '/v1/gateway-devices');
        devices = (Array.isArray(data) ? data : []).filter(isAirConditioner);
      } catch (error) {
        await prisma.daikinAccount.update({
          where: { id: accountId },
          data: { lastError: describeError(error), lastAttemptAt: now },
        });
        throw error;
      }

      const account = await prisma.daikinAccount.findUniqueOrThrow({
        where: { id: accountId },
        include: { units: true, user: { select: { email: true } } },
      });
      const known = new Map(account.units.map((u) => [u.deviceId, u]));
      await prisma.$transaction(async (tx) => {
        for (const device of devices) {
          const prev = known.get(device.id);
          // An offline unit reports its last known state: keep the on-period as it was
          const leftOn = isUnitOnline(device)
            ? nextLeftOnState(
                { onSince: prev?.onSince ?? null, alertSentAt: prev?.alertSentAt ?? null },
                unitPower(device),
                now
              )
            : { onSince: prev?.onSince ?? null, alertSentAt: prev?.alertSentAt ?? null };
          const raw = device as unknown as Prisma.InputJsonValue;
          await tx.daikinUnit.upsert({
            where: { accountId_deviceId: { accountId, deviceId: device.id } },
            create: { accountId, deviceId: device.id, raw, ...leftOn },
            update: { raw, ...leftOn },
          });
        }
        await tx.daikinUnit.deleteMany({ where: { accountId, deviceId: { notIn: devices.map((d) => d.id) } } });
        await tx.daikinAccount.update({ where: { id: accountId }, data: { lastReadAt: now, lastAttemptAt: now, lastError: null } });
      });
      await this.sendLeftOnAlerts(accountId, now);
    });
  }

  private async sendLeftOnAlerts(accountId: string, now: Date): Promise<void> {
    if (!isMailConfigured()) return;
    const account = await prisma.daikinAccount.findUnique({
      where: { id: accountId },
      include: { units: true, user: { select: { email: true } } },
    });
    if (!account?.leftOnAlertHours) return;
    for (const unit of account.units) {
      const device = unit.raw as unknown as DaikinRawDevice;
      const state = { onSince: unit.onSince, alertSentAt: unit.alertSentAt };
      if (!shouldSendLeftOnAlert(state, account.leftOnAlertHours, isUnitOnline(device), now)) continue;
      const claimed = await prisma.daikinUnit.updateMany({
        where: { id: unit.id, alertSentAt: null },
        data: { alertSentAt: now },
      });
      if (claimed.count === 0) continue;
      const dto = toUnitDTO(unit.id, device, { onSince: unit.onSince, now });
      const result = await sendMail({
        to: account.user.email,
        fromName: 'Tracking Me',
        ...buildLeftOnEmail({
          unitName: dto.name,
          onSince: unit.onSince!,
          now,
          mode: dto.mode,
          setpoint: dto.setpoint?.value ?? null,
          roomTemperature: dto.roomTemperature,
          link: `${frontendUrl()}/casa`,
        }),
      });
      // Not delivered: the next read tries again
      if (result.status !== 'SENT') await prisma.daikinUnit.update({ where: { id: unit.id }, data: { alertSentAt: null } });
    }
  }

  // --- Sign-in --------------------------------------------------------------------

  connectUrl(userId: string, apiBase: string): string {
    const creds = daikinCredentials();
    if (!creds) throw new AppError('Il server non ha ancora le chiavi Daikin (DAIKIN_CLIENT_ID e DAIKIN_CLIENT_SECRET).', 409, 'DAIKIN_NOT_CONFIGURED');
    return authorizeUrl(creds.clientId, daikinRedirectUri(apiBase), signValue(STATE_PURPOSE, userId, STATE_TTL_MS));
  }

  /** Daikin sends the browser back here with a code; returns the page to go to */
  async handleCallback(query: { code?: string; state?: string; error?: string }, apiBase: string): Promise<string> {
    if (query.error) {
      return daikinReturnUrl('error', query.error === 'access_denied' ? 'Accesso non autorizzato su Daikin' : query.error);
    }
    const userId = query.state ? verifySignedValue(STATE_PURPOSE, query.state) : null;
    if (!userId || !query.code) return daikinReturnUrl('error', 'Collegamento scaduto o non valido, riprova');
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) return daikinReturnUrl('error', 'Utente non trovato');

    let tokens: DaikinTokens;
    try {
      tokens = await exchangeCode(query.code, daikinRedirectUri(apiBase));
    } catch (error) {
      console.error('Daikin code exchange failed:', error);
      return daikinReturnUrl('error', 'Daikin non ha accettato il collegamento, riprova');
    }
    const sealed = {
      accessToken: sealSecret(tokens.accessToken),
      refreshToken: sealSecret(tokens.refreshToken),
      tokenExpiresAt: tokens.expiresAt,
      needsReconnect: false,
      lastError: null,
      blockedUntil: null,
    };
    const account = await prisma.daikinAccount.upsert({
      where: { userId },
      create: { userId, ...sealed },
      update: sealed,
    });
    // First read straight away, so the page shows the units on return
    await this.read(account.id).catch((error) => console.error('Daikin first read failed:', error));
    return daikinReturnUrl('connected');
  }

  async disconnect(userId: string): Promise<void> {
    const account = await prisma.daikinAccount.findUnique({ where: { userId } });
    if (!account) return;
    await prisma.daikinAccount.delete({ where: { id: account.id } });
    try {
      await revokeToken(openSecret(account.refreshToken));
    } catch {
      // the key changed: nothing to revoke with
    }
  }

  // --- The page ---------------------------------------------------------------------

  async get(userId: string, apiBase: string): Promise<DaikinStateDTO> {
    const now = new Date();
    const [user, account] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } }),
      prisma.daikinAccount.findUnique({ where: { userId }, include: { units: { orderBy: { createdAt: 'asc' } } } }),
    ]);
    const units: DaikinUnitDTO[] = (account?.units ?? [])
      .map((u) => toUnitDTO(u.id, u.raw as unknown as DaikinRawDevice, { onSince: u.onSince, now }))
      .sort((a, b) => a.name.localeCompare(b.name, 'it'));
    const blocked = account?.blockedUntil && account.blockedUntil > now ? account.blockedUntil : null;
    const tried = account?.lastAttemptAt;
    const nextRead = tried ? new Date(tried.getTime() + DAIKIN_POLL_MINUTES * MINUTE) : null;
    const canRefresh = tried
      ? new Date(tried.getTime() + DAIKIN_MANUAL_REFRESH_MINUTES * MINUTE)
      : null;
    return {
      role: 'OWNER',
      canControl: true,
      configured: daikinCredentials() !== null,
      redirectUri: daikinRedirectUri(apiBase),
      connected: account !== null,
      needsReconnect: account?.needsReconnect ?? false,
      units,
      lastReadAt: account?.lastReadAt?.toISOString() ?? null,
      nextReadAt: account && !account.needsReconnect ? (blocked ?? nextRead ?? now).toISOString() : null,
      lastError: account?.lastError ?? null,
      callsLeftToday: account?.callsLeftToday ?? null,
      dailyLimit: DAIKIN_DAILY_LIMIT,
      blockedUntil: blocked?.toISOString() ?? null,
      canRefreshAt: canRefresh && canRefresh > now ? canRefresh.toISOString() : null,
      leftOnAlertHours: account?.leftOnAlertHours ?? null,
      ownerEmail: user.email,
      emailConfigured: isMailConfigured(),
    };
  }

  private async accountOf(userId: string): Promise<AccountRow> {
    const account = await prisma.daikinAccount.findUnique({
      where: { userId },
      include: { units: true, user: { select: { email: true } } },
    });
    if (!account) throw new AppError('Account Daikin non collegato', 404, 'DAIKIN_NOT_CONNECTED');
    if (account.needsReconnect) throw new AppError('Ricollega l’account Daikin', 409, 'DAIKIN_RECONNECT');
    return account;
  }

  private assertNotBlocked(account: AccountRow): void {
    if (account.blockedUntil && account.blockedUntil > new Date()) {
      throw new AppError('Daikin ha raggiunto il limite di richieste: riprova più tardi.', 429, 'DAIKIN_RATE_LIMITED');
    }
  }

  async refreshNow(userId: string): Promise<void> {
    const account = await this.accountOf(userId);
    this.assertNotBlocked(account);
    if (account.lastAttemptAt && Date.now() - account.lastAttemptAt.getTime() < DAIKIN_MANUAL_REFRESH_MINUTES * MINUTE) {
      throw new AppError('Ho appena letto i condizionatori: riprova tra un paio di minuti.', 429, 'DAIKIN_TOO_SOON');
    }
    try {
      await this.read(account.id);
    } catch (error) {
      throw new AppError(describeError(error), 502, 'DAIKIN_READ_FAILED');
    }
  }

  async updateUnit(userId: string, unitId: string, change: UpdateDaikinUnitDTO): Promise<void> {
    const account = await this.accountOf(userId);
    this.assertNotBlocked(account);
    const unit = account.units.find((u) => u.id === unitId);
    if (!unit) throw new AppError('Condizionatore non trovato', 404, 'NOT_FOUND');

    await this.serialize(account.id, async () => {
      let device = unit.raw as unknown as DaikinRawDevice;
      if (!isUnitOnline(device)) {
        throw new AppError('Il condizionatore non è collegato a internet: non posso mandargli comandi.', 409, 'DAIKIN_OFFLINE');
      }
      let patches;
      try {
        patches = buildPatches(device, change);
      } catch (error) {
        throw new AppError((error as Error).message, 400, 'DAIKIN_UNSUPPORTED');
      }
      const powerBefore = unitPower(device);
      let failure: unknown = null;
      for (const patch of patches) {
        try {
          await this.call(
            account.id,
            `/v1/gateway-devices/${encodeURIComponent(device.id)}/management-points/${encodeURIComponent(patch.embeddedId)}/characteristics/${patch.characteristic}`,
            { method: 'PATCH', body: patch.body }
          );
          device = applyPatch(device, patch);
        } catch (error) {
          failure = error;
          break;
        }
      }
      // Whatever went through is kept, so the page matches the unit
      const powerAfter = unitPower(device);
      await prisma.daikinUnit.update({
        where: { id: unit.id },
        data: {
          raw: device as unknown as Prisma.InputJsonValue,
          ...(powerAfter !== powerBefore
            ? nextLeftOnState({ onSince: null, alertSentAt: null }, powerAfter, new Date())
            : {}),
        },
      });
      if (failure) {
        await prisma.daikinAccount
          .update({ where: { id: account.id }, data: { lastError: describeError(failure) } })
          .catch(() => undefined);
        throw new AppError(describeError(failure), failure instanceof DaikinRateLimitError ? 429 : 502, 'DAIKIN_COMMAND_FAILED');
      }
    });
  }

  async updateSettings(userId: string, data: UpdateDaikinSettingsDTO): Promise<void> {
    const account = await prisma.daikinAccount.findUnique({ where: { userId } });
    if (!account) throw new AppError('Account Daikin non collegato', 404, 'DAIKIN_NOT_CONNECTED');
    await prisma.daikinAccount.update({ where: { id: account.id }, data: { leftOnAlertHours: data.leftOnAlertHours } });
  }
}

export const daikinService = new DaikinService();
