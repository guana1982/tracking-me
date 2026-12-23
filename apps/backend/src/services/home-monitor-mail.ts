import type { HomeEnergyDTO, HomeOutageKind, HomeOutageStatsDTO, HomePowerState } from '@budget/shared';
import { HOME_FRIDGE_SAFE_HOURS, HOME_PLUG_NAMES } from '@budget/shared';
import { escapeHtml } from './tricount-invite.js';

export function formatHomeTime(date: Date): string {
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** "45 min", "2 h 5 min", "1 g 3 h" */
export function formatDuration(ms: number): string {
  const total = Math.max(1, Math.round(ms / 60_000));
  if (total < 60) return `${total} min`;
  const hours = Math.floor(total / 60);
  if (hours < 24) return total % 60 ? `${hours} h ${total % 60} min` : `${hours} h`;
  return hours % 24 ? `${Math.floor(hours / 24)} g ${hours % 24} h` : `${Math.floor(hours / 24)} g`;
}

export interface HomeAlertInput {
  homeName: string;
  kind: HomeOutageKind;
  startedAt: Date;
  /** null for the "it's down" email */
  endedAt: Date | null;
  power: HomePowerState;
  hasUps: boolean;
  /** For the owner and for contacts who can open the page */
  link: string | null;
}

export interface HomeEmail {
  subject: string;
  text: string;
  html: string;
}

export function renderHomeEmail(subject: string, accent: string, paragraphs: string[], link: string | null): HomeEmail {
  const text = [...paragraphs, ...(link ? [`Apri la pagina Casa: ${link}`] : [])].join('\n\n');
  const body = paragraphs.map((p) => `<p style="margin:0 0 12px;line-height:1.5">${escapeHtml(p)}</p>`).join('\n');
  const button = link
    ? `<p style="margin:20px 0 0"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:600">Apri la pagina Casa</a></p>`
    : '';
  const html = `<!doctype html>
<html lang="it"><body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-top:4px solid ${accent};border-radius:16px;padding:28px">
<h1 style="margin:0 0 16px;font-size:20px">${escapeHtml(subject)}</h1>
${body}
${button}
  </div>
</body></html>`;
  return { subject, text, html };
}

export function buildHomeAlertEmail(input: HomeAlertInput): HomeEmail {
  const { homeName, kind, startedAt, endedAt, power, hasUps, link } = input;
  const since = formatHomeTime(startedAt);

  if (endedAt) {
    const lasted = `È mancata per circa ${formatDuration(endedAt.getTime() - startedAt.getTime())}, da ${since} a ${formatHomeTime(endedAt)}.`;
    if (kind === 'POWER') {
      const long = endedAt.getTime() - startedAt.getTime() >= HOME_FRIDGE_SAFE_HOURS * 3_600_000;
      return renderHomeEmail(
        `${homeName}: la corrente è tornata`,
        '#10b981',
        [lasted, ...(long ? [`Il frigorifero è rimasto spento più di ${HOME_FRIDGE_SAFE_HOURS} ore: controlla gli alimenti prima di consumarli.`] : [])],
        link
      );
    }
    const powerNow =
      power === 'OFF'
        ? 'Attenzione: la corrente risulta ancora assente.'
        : power === 'ON'
          ? 'La corrente c’è.'
          : 'Sto verificando se c’è corrente: se manca, arriva un altro avviso tra pochi minuti.';
    return hasUps
      ? renderHomeEmail(`${homeName}: internet è tornato`, '#10b981', [lasted.replace('mancata', 'mancato'), powerNow], link)
      : renderHomeEmail(
          `${homeName}: la casa risponde di nuovo`,
          '#10b981',
          [lasted.replace('È mancata', 'Nessun segnale'), powerNow],
          link
        );
  }

  if (kind === 'POWER') {
    return renderHomeEmail(
      `${homeName}: manca la corrente`,
      '#ef4444',
      [
        `La corrente manca da ${since}.`,
        'Potrebbe essere scattato il salvavita: serve qualcuno che entri in casa e lo riarmi.',
        `Il frigorifero, se resta chiuso, tiene il freddo per circa ${HOME_FRIDGE_SAFE_HOURS} ore.`,
      ],
      link
    );
  }
  if (!hasUps && power !== 'OFF') {
    return renderHomeEmail(
      `${homeName}: nessun segnale, forse manca la corrente`,
      '#f59e0b',
      [
        `Nessun segnale da casa da ${since}.`,
        'Può mancare la corrente, per esempio perché è scattato il salvavita, oppure solo internet: da qui non posso distinguerlo.',
        `Conviene far controllare. Il frigorifero, se resta chiuso, tiene il freddo per circa ${HOME_FRIDGE_SAFE_HOURS} ore.`,
      ],
      link
    );
  }
  return renderHomeEmail(
    `${homeName}: internet non risponde`,
    '#f59e0b',
    [
      `Nessun segnale da casa da ${since}.`,
      power === 'OFF'
        ? `La corrente mancava già${hasUps ? ': probabilmente si è scaricata la batteria del gruppo di continuità' : ''}.`
        : 'Finché la linea non torna non posso sapere se c’è corrente. Se dura a lungo, conviene far controllare il frigorifero.',
    ],
    link
  );
}

const number = (value: number, digits: number) =>
  value.toLocaleString('it-IT', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const euro = (value: number) => `${number(value, 2)} €`;

export interface HomeMonthlyEmailInput {
  homeName: string;
  energy: HomeEnergyDTO;
  outages: { power: HomeOutageStatsDTO; internet: HomeOutageStatsDTO };
  link: string;
}

/** On the first of the month: what the plugs measured, and how often power or internet went */
export function buildHomeMonthlyEmail({ homeName, energy, outages, link }: HomeMonthlyEmailInput): HomeEmail {
  const month = new Intl.DateTimeFormat('it-IT', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(
    new Date(`${energy.month}-01T00:00:00Z`)
  );
  const change = energy.totalKwh - energy.previousKwh;
  const down = (label: string, stats: HomeOutageStatsDTO) =>
    stats.count === 0
      ? `${label}: nessuna interruzione.`
      : `${label}: ${stats.count} ${stats.count === 1 ? 'interruzione' : 'interruzioni'}, ${formatDuration(stats.totalMinutes * 60_000)} in tutto.`;
  return renderHomeEmail(
    `${homeName}: i consumi di ${month}`,
    '#0ea5e9',
    [
      `Le prese hanno misurato ${number(energy.totalKwh, 1)} kWh, circa ${euro(energy.totalCost)}.`,
      ...energy.plugs.map((p) => `${HOME_PLUG_NAMES[p.role]}: ${number(p.kwh, 1)} kWh, circa ${euro(p.cost)}.`),
      ...(energy.previousKwh > 0
        ? [`Rispetto al mese prima: ${number(Math.abs(change), 1)} kWh in ${change >= 0 ? 'più' : 'meno'}.`]
        : []),
      down('Corrente', outages.power),
      down('Internet', outages.internet),
      `Costo calcolato a ${euro(energy.kwhPrice)} per kWh.`,
    ],
    link
  );
}

export function buildHomeTestEmail(homeName: string, link: string | null): HomeEmail {
  return renderHomeEmail(
    `${homeName}: email di prova`,
    '#0ea5e9',
    ['Gli avvisi funzionano. Se in casa manca la corrente o cade internet, il messaggio arriva a questo indirizzo.'],
    link
  );
}

export interface HomeInviteInput {
  inviterName: string;
  inviteeName: string;
  inviteeEmail: string;
  homeName: string;
  canControlAc: boolean;
  link: string;
}

export function buildHomeInviteEmail(input: HomeInviteInput): HomeEmail {
  return renderHomeEmail(
    `${input.inviterName} ti ha dato accesso a "${input.homeName}"`,
    '#0ea5e9',
    [
      `Ciao ${input.inviteeName},`,
      `${input.inviterName} ti ha dato accesso alla pagina Casa su Tracking Me: vedi se in casa c’è corrente e internet, lo storico delle interruzioni${input.canControlAc ? ' e i condizionatori, che puoi anche accendere e spegnere' : ' e lo stato dei condizionatori'}.`,
      `Entra con "Accedi con Google" usando questo account: ${input.inviteeEmail}.`,
    ],
    input.link
  );
}
