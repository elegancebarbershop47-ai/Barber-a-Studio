import type {
  Appointment,
  AppointmentStatus,
  BlockedSlot,
  BusySlot,
  ServiceId,
  ServiceItem,
} from '../types/booking';

export interface PublicStudioState {
  services: ServiceItem[];
  blockedSlots: BlockedSlot[];
  busySlots: BusySlot[];
  studioWhatsApp: string;
}

export interface AdminOverviewResponse {
  appointments: Appointment[];
  blockedSlots: BlockedSlot[];
  services: ServiceItem[];
  studioWhatsApp: string;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || 'Error de conexión con el servidor.');
  }
  return data;
}

export async function fetchPublicStudio(): Promise<PublicStudioState> {
  const res = await fetch('/api/studio', { cache: 'no-store' });
  return handleResponse<PublicStudioState>(res);
}

export async function createAppointmentApi(payload: {
  serviceId: ServiceId;
  dateStr: string;
  startMinutes: number;
  clientName: string;
  clientPhone: string;
  notes?: string;
}): Promise<Appointment> {
  const res = await fetch('/api/appointments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ appointment: Appointment }>(res);
  return data.appointment;
}

export async function lookupAppointmentsApi(query: string): Promise<Appointment[]> {
  const res = await fetch(
    `/api/appointments/lookup?q=${encodeURIComponent(query)}`,
    { cache: 'no-store' }
  );
  const data = await handleResponse<{ appointments: Appointment[] }>(res);
  return data.appointments;
}

export async function cancelClientAppointmentApi(
  id: string,
  code: string
): Promise<Appointment> {
  const res = await fetch(`/api/appointments/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = await handleResponse<{ appointment: Appointment }>(res);
  return data.appointment;
}

export async function adminLoginApi(pin: string): Promise<string> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  const data = await handleResponse<{ token: string }>(res);
  return data.token;
}

export async function adminLogoutApi(token: string): Promise<void> {
  await fetch('/api/admin/logout', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => undefined);
}

export async function fetchAdminOverviewApi(
  token: string
): Promise<AdminOverviewResponse> {
  const res = await fetch('/api/admin/overview', {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleResponse<AdminOverviewResponse>(res);
}

export async function updateAppointmentStatusApi(
  token: string,
  id: string,
  status: AppointmentStatus
): Promise<Appointment> {
  const res = await fetch(`/api/admin/appointments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ status }),
  });
  const data = await handleResponse<{ appointment: Appointment }>(res);
  return data.appointment;
}

export async function addBlockedSlotApi(
  token: string,
  payload: {
    dateStr: string;
    startMinutes: number;
    endMinutes: number;
    reason: string;
  }
): Promise<BlockedSlot> {
  const res = await fetch('/api/admin/blocks', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ block: BlockedSlot }>(res);
  return data.block;
}

export async function removeBlockedSlotApi(
  token: string,
  id: string
): Promise<void> {
  const res = await fetch(`/api/admin/blocks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await handleResponse<{ ok: boolean }>(res);
}

export async function updateServiceDurationApi(
  token: string,
  payload: { reset?: boolean; serviceId?: ServiceId; durationMinutes?: number }
): Promise<ServiceItem[]> {
  const res = await fetch('/api/admin/services', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await handleResponse<{ services: ServiceItem[] }>(res);
  return data.services;
}

export async function updateAdminSettingsApi(
  token: string,
  payload: { studioWhatsApp?: string; currentPin?: string; newPin?: string }
): Promise<{ studioWhatsApp: string; pinUpdated: boolean }> {
  const res = await fetch('/api/admin/settings', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  return handleResponse<{ studioWhatsApp: string; pinUpdated: boolean }>(res);
}
