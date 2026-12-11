import { MONTH_NAMES_ES, STUDIO_INFO, WEEKLY_SCHEDULE } from '../data/studioConfig';
import type { Appointment, AvailableSlot, BlockedSlot, BusySlot } from '../types/booking';

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function formatDuration(minutes: number): string {
  if (minutes < 60 || minutes === 60) {
    return `${minutes} min`;
  }
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}min`;
}

export function formatMinutesTo12h(totalMinutes: number): string {
  const hours24 = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${pad2(mins)} ${period}`;
}

export function formatSpanishDateLong(dateStr: string): string {
  const date = parseDateStr(dateStr);
  const daySchedule = WEEKLY_SCHEDULE[date.getDay()];
  const dayNum = date.getDate();
  const monthName = MONTH_NAMES_ES[date.getMonth()];
  const year = date.getFullYear();
  return `${daySchedule.name}, ${dayNum} de ${monthName} ${year}`;
}

export function formatSpanishDateShort(dateStr: string): string {
  const date = parseDateStr(dateStr);
  const daySchedule = WEEKLY_SCHEDULE[date.getDay()];
  const dayNum = date.getDate();
  const monthShort = MONTH_NAMES_ES[date.getMonth()].slice(0, 3);
  return `${daySchedule.shortName} ${dayNum} ${monthShort}`;
}

export function isDateBookable(dateStr: string, now: Date = new Date()): boolean {
  const todayStr = toDateStr(now);
  if (dateStr < todayStr) return false;
  const date = parseDateStr(dateStr);
  const daySchedule = WEEKLY_SCHEDULE[date.getDay()];
  return daySchedule.isOpen;
}

export function findNextOpenDateStr(fromDate: Date = new Date()): string {
  const cursor = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  for (let i = 0; i < 30; i++) {
    const candidateStr = toDateStr(cursor);
    const schedule = WEEKLY_SCHEDULE[cursor.getDay()];
    if (schedule.isOpen) {
      // Si es hoy, verificar que aún falte al menos 45 min antes del cierre del último bloque
      if (i === 0) {
        const currentMins = fromDate.getHours() * 60 + fromDate.getMinutes();
        const lastBlock = schedule.blocks[schedule.blocks.length - 1];
        if (lastBlock && currentMins + 45 <= lastBlock.endMinutes) {
          return candidateStr;
        }
      } else {
        return candidateStr;
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return toDateStr(fromDate);
}

export function getAvailableSlotsForDate(
  dateStr: string,
  durationMinutes: number,
  busySlots: BusySlot[],
  blockedSlots: BlockedSlot[],
  now: Date = new Date()
): AvailableSlot[] {
  const date = parseDateStr(dateStr);
  const schedule = WEEKLY_SCHEDULE[date.getDay()];
  if (!schedule || !schedule.isOpen) {
    return [];
  }

  const todayStr = toDateStr(now);
  const isToday = dateStr === todayStr;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  const activeDayAppointments = busySlots.filter((a) => a.dateStr === dateStr);
  const dayBlocked = blockedSlots.filter((b) => b.dateStr === dateStr);

  const slots: AvailableSlot[] = [];
  const STEP_MINUTES = 30;

  for (const block of schedule.blocks) {
    for (
      let start = block.startMinutes;
      start + durationMinutes <= block.endMinutes;
      start += STEP_MINUTES
    ) {
      const end = start + durationMinutes;
      const period: 'mañana' | 'tarde' = start < 13 * 60 ? 'mañana' : 'tarde';

      let unavailableReason: AvailableSlot['unavailableReason'];

      if (isToday && start <= currentMinutes + 15) {
        unavailableReason = 'pasado';
      } else if (
        dayBlocked.some((b) => start < b.endMinutes && end > b.startMinutes)
      ) {
        unavailableReason = 'bloqueado';
      } else if (
        activeDayAppointments.some(
          (a) => start < a.endMinutes && end > a.startMinutes
        )
      ) {
        unavailableReason = 'ocupado';
      }

      slots.push({
        startMinutes: start,
        endMinutes: end,
        startLabel: formatMinutesTo12h(start),
        endLabel: formatMinutesTo12h(end),
        period,
        available: !unavailableReason,
        unavailableReason,
      });
    }
  }

  return slots;
}

export function getStudioLiveStatus(now: Date = new Date()): {
  isOpenNow: boolean;
  headline: string;
  detail: string;
} {
  const schedule = WEEKLY_SCHEDULE[now.getDay()];
  const currentMins = now.getHours() * 60 + now.getMinutes();

  if (!schedule.isOpen) {
    return {
      isOpenNow: false,
      headline: 'Cerrado los martes',
      detail: 'Próxima apertura: miércoles a las 10:00 AM',
    };
  }

  for (const block of schedule.blocks) {
    if (currentMins >= block.startMinutes && currentMins < block.endMinutes) {
      return {
        isOpenNow: true,
        headline: 'Estudio abierto ahora',
        detail: `Atendiendo hasta las ${formatMinutesTo12h(block.endMinutes)}`,
      };
    }
  }

  // Verificar si está en descanso de 1:00 PM a 2:00 PM
  if (schedule.blocks.length === 2 && currentMins >= 13 * 60 && currentMins < 14 * 60) {
    return {
      isOpenNow: false,
      headline: 'Pausa de mediodía',
      detail: 'Reanudamos servicio hoy a las 2:00 PM',
    };
  }

  if (currentMins < schedule.blocks[0].startMinutes) {
    return {
      isOpenNow: false,
      headline: `Abre hoy a las ${formatMinutesTo12h(schedule.blocks[0].startMinutes)}`,
      detail: schedule.displayHours,
    };
  }

  // Ya cerró hoy; calcular siguiente día hábil
  const nextDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  for (let i = 0; i < 7; i++) {
    const nextSched = WEEKLY_SCHEDULE[nextDate.getDay()];
    if (nextSched.isOpen) {
      return {
        isOpenNow: false,
        headline: 'Cerrado por hoy',
        detail: `Próxima apertura: ${nextSched.name.toLowerCase()} ${formatMinutesTo12h(nextSched.blocks[0].startMinutes)}`,
      };
    }
    nextDate.setDate(nextDate.getDate() + 1);
  }

  return {
    isOpenNow: false,
    headline: 'Cerrado por hoy',
    detail: schedule.displayHours,
  };
}

export function generateReservationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ELG-${suffix}`;
}

export function downloadICSInvite(appointment: Appointment): void {
  const [y, m, d] = appointment.dateStr.split('-').map(Number);
  const startDate = new Date(
    y,
    m - 1,
    d,
    Math.floor(appointment.startMinutes / 60),
    appointment.startMinutes % 60
  );
  const endDate = new Date(
    y,
    m - 1,
    d,
    Math.floor(appointment.endMinutes / 60),
    appointment.endMinutes % 60
  );

  const fmtICS = (dt: Date) =>
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Elegance Studio Barberia//Reservas//ES',
    'BEGIN:VEVENT',
    `UID:${appointment.id}@elegancestudio`,
    `DTSTAMP:${fmtICS(new Date())}`,
    `DTSTART:${fmtICS(startDate)}`,
    `DTEND:${fmtICS(endDate)}`,
    `SUMMARY:${STUDIO_INFO.name} — ${appointment.serviceName}`,
    `DESCRIPTION:Código de reserva: ${appointment.code}\\nServicio: ${appointment.serviceName} (${appointment.durationMinutes} min)\\nCliente: ${appointment.clientName}`,
    `LOCATION:${STUDIO_INFO.name}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `cita-${appointment.code.toLowerCase()}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  return digits
    ? `https://wa.me/${digits}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export function buildBarberWhatsAppMessage(appointment: Appointment): string {
  return [
    `Nueva cita agendada en ${STUDIO_INFO.name}`,
    `Código: ${appointment.code}`,
    `Servicio: ${appointment.serviceName} (${formatDuration(appointment.durationMinutes)})`,
    `Fecha: ${formatSpanishDateLong(appointment.dateStr)}`,
    `Horario: ${formatMinutesTo12h(appointment.startMinutes)} – ${formatMinutesTo12h(appointment.endMinutes)}`,
    `Cliente: ${appointment.clientName}`,
    `Teléfono: ${appointment.clientPhone}`,
    ...(appointment.notes ? [`Notas: ${appointment.notes}`] : []),
  ].join('\n');
}

export function buildClientReminderMessage(appointment: Appointment): string {
  return [
    `Hola ${appointment.clientName}, te confirmamos tu cita en ${STUDIO_INFO.name}.`,
    `Servicio: ${appointment.serviceName}`,
    `Fecha: ${formatSpanishDateLong(appointment.dateStr)}`,
    `Horario: ${formatMinutesTo12h(appointment.startMinutes)} – ${formatMinutesTo12h(appointment.endMinutes)}`,
    `Código de reserva: ${appointment.code}`,
  ].join('\n');
}

export function buildGoogleCalendarUrl(appointment: Appointment): string {
  const [y, m, d] = appointment.dateStr.split('-').map(Number);
  const startDate = new Date(
    y,
    m - 1,
    d,
    Math.floor(appointment.startMinutes / 60),
    appointment.startMinutes % 60
  );
  const endDate = new Date(
    y,
    m - 1,
    d,
    Math.floor(appointment.endMinutes / 60),
    appointment.endMinutes % 60
  );

  const fmtGCal = (dt: Date) =>
    `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`;

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${STUDIO_INFO.name} — ${appointment.serviceName}`,
    dates: `${fmtGCal(startDate)}/${fmtGCal(endDate)}`,
    details: [
      `Código: ${appointment.code}`,
      `Servicio: ${appointment.serviceName} (${formatDuration(appointment.durationMinutes)})`,
      `Cliente: ${appointment.clientName}`,
      `Teléfono: ${appointment.clientPhone}`,
      ...(appointment.notes ? [`Notas: ${appointment.notes}`] : []),
    ].join('\n'),
    add: STUDIO_INFO.email,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
