import type { DaikinMode } from '@budget/shared';
import { modeLabel } from './daikin-logic.js';
import { formatDuration, formatHomeTime, type HomeEmail, renderHomeEmail } from './home-monitor-mail.js';

export interface LeftOnEmailInput {
  unitName: string;
  onSince: Date;
  now: Date;
  mode: DaikinMode | null;
  setpoint: number | null;
  roomTemperature: number | null;
  link: string;
}

export function buildLeftOnEmail(input: LeftOnEmailInput): HomeEmail {
  const { unitName, onSince, now, mode, setpoint, roomTemperature, link } = input;
  const settings = [modeLabel(mode), setpoint !== null ? `${setpoint} °C` : null].filter(Boolean).join(', ');
  const room = roomTemperature !== null ? ` In stanza ci sono ${roomTemperature.toFixed(1)} °C.` : '';
  return renderHomeEmail(
    `${unitName}: condizionatore acceso da ${formatDuration(now.getTime() - onSince.getTime())}`,
    '#0ea5e9',
    [
      `Il condizionatore ${unitName} è acceso da ${formatHomeTime(onSince)} (${settings}).${room}`,
      'Se non serve, puoi spegnerlo dalla pagina Casa anche da fuori.',
    ],
    link
  );
}
