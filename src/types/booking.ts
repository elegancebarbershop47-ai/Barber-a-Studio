export type ServiceId =
  | 'corte'
  | 'corte_barba'
  | 'corte_mascarilla'
  | 'ondulacion_permanente';

export interface ServiceItem {
  id: ServiceId;
  indexLabel: string;
  name: string;
  tagline: string;
  description: string;
  durationMinutes: number;
  image: string;
  includes: string[];
}

export interface TimeBlock {
  startMinutes: number;
  endMinutes: number;
  label: string;
}

export interface DaySchedule {
  dayOfWeek: number; // 0 = Domingo, 1 = Lunes, ..., 6 = Sábado
  name: string;
  shortName: string;
  isOpen: boolean;
  displayHours: string;
  blocks: TimeBlock[];
}

export type AppointmentStatus = 'confirmada' | 'completada' | 'cancelada';

export interface Appointment {
  id: string;
  code: string;
  serviceId: ServiceId;
  serviceName: string;
  durationMinutes: number;
  dateStr: string; // YYYY-MM-DD
  startMinutes: number;
  endMinutes: number;
  clientName: string;
  clientPhone: string;
  notes?: string;
  status: AppointmentStatus;
  createdAt: string;
}

export interface BlockedSlot {
  id: string;
  dateStr: string; // YYYY-MM-DD
  startMinutes: number;
  endMinutes: number;
  reason: string;
}

export interface AvailableSlot {
  startMinutes: number;
  endMinutes: number;
  startLabel: string;
  endLabel: string;
  period: 'mañana' | 'tarde';
  available: boolean;
  unavailableReason?: 'ocupado' | 'pasado' | 'bloqueado';
}

export interface BusySlot {
  dateStr: string;
  startMinutes: number;
  endMinutes: number;
}
