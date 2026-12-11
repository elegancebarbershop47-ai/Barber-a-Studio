import {
  Ban,
  Calendar as CalendarIcon,
  CalendarX2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Lock,
  LogOut,
  MessageCircle,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  DAY_HEADERS_CALENDAR,
  DEFAULT_SERVICES,
  MONTH_NAMES_ES,
  STUDIO_INFO,
  WEEKLY_SCHEDULE,
} from '../data/studioConfig';
import {
  Appointment,
  AppointmentStatus,
  BlockedSlot,
  BusySlot,
  ServiceId,
  ServiceItem,
} from '../types/booking';
import { lookupAppointmentsApi } from '../utils/api';
import {
  buildBarberWhatsAppMessage,
  buildClientReminderMessage,
  buildGoogleCalendarUrl,
  buildWhatsAppUrl,
  downloadICSInvite,
  formatDuration,
  formatMinutesTo12h,
  formatSpanishDateLong,
  formatSpanishDateShort,
  getAvailableSlotsForDate,
  isDateBookable,
  pad2,
  parseDateStr,
  toDateStr,
} from '../utils/schedule';
import type { HubTab } from './Navbar';

interface BookingHubSectionProps {
  activeTab: HubTab;
  onChangeTab: (tab: HubTab) => void;
  services: ServiceItem[];
  selectedServiceId: ServiceId;
  onSelectService: (id: ServiceId) => void;
  busySlots: BusySlot[];
  blockedSlots: BlockedSlot[];
  appointments: Appointment[];
  studioWhatsApp: string;
  isAdminAuthenticated: boolean;
  onCreateAppointment: (payload: {
    serviceId: ServiceId;
    dateStr: string;
    startMinutes: number;
    clientName: string;
    clientPhone: string;
    notes?: string;
  }) => Promise<Appointment>;
  onClientCancelAppointment: (id: string, code: string) => Promise<Appointment>;
  onAdminLogin: (pin: string) => Promise<void>;
  onAdminLogout: () => Promise<void>;
  onUpdateAppointmentStatus: (
    id: string,
    status: AppointmentStatus
  ) => Promise<void>;
  onAddBlockedSlot: (payload: {
    dateStr: string;
    startMinutes: number;
    endMinutes: number;
    reason: string;
  }) => Promise<void>;
  onRemoveBlockedSlot: (id: string) => Promise<void>;
  onUpdateService: (
    id: ServiceId,
    updates: { durationMinutes: number }
  ) => Promise<void>;
  onResetServices: () => Promise<void>;
  onUpdateAdminSettings: (payload: {
    studioWhatsApp?: string;
    currentPin?: string;
    newPin?: string;
  }) => Promise<{ studioWhatsApp: string; pinUpdated: boolean }>;
}

export default function BookingHubSection({
  activeTab,
  onChangeTab,
  services,
  selectedServiceId,
  onSelectService,
  busySlots,
  blockedSlots,
  appointments,
  studioWhatsApp,
  isAdminAuthenticated,
  onCreateAppointment,
  onClientCancelAppointment,
  onAdminLogin,
  onAdminLogout,
  onUpdateAppointmentStatus,
  onAddBlockedSlot,
  onRemoveBlockedSlot,
  onUpdateService,
  onResetServices,
  onUpdateAdminSettings,
}: BookingHubSectionProps) {
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => toDateStr(today), [today]);

  // Estado Reserva
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => {
    const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    for (let i = 0; i < 30; i++) {
      const candidate = toDateStr(cursor);
      if (isDateBookable(candidate, today)) return candidate;
      cursor.setDate(cursor.getDate() + 1);
    }
    return todayStr;
  });

  const [viewYear, setViewYear] = useState<number>(() =>
    parseDateStr(selectedDateStr).getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(() =>
    parseDateStr(selectedDateStr).getMonth()
  );
  const [selectedStartMinutes, setSelectedStartMinutes] = useState<number | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [confirmedAppointment, setConfirmedAppointment] =
    useState<Appointment | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Estado Consulta Cliente
  const [lookupQuery, setLookupQuery] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResults, setLookupResults] = useState<Appointment[]>([]);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Estado Acceso Privado & Agenda Barbero
  const [pinInput, setPinInput] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'todas' | AppointmentStatus>('todas');
  const [agendaSearch, setAgendaSearch] = useState('');
  const [updatingApptId, setUpdatingApptId] = useState<string | null>(null);

  const [blockDateStr, setBlockDateStr] = useState(() => toDateStr(new Date()));
  const [blockMode, setBlockMode] = useState<'rango' | 'dia_completo'>('rango');
  const [blockStartHour, setBlockStartHour] = useState('14:00');
  const [blockEndHour, setBlockEndHour] = useState('16:00');
  const [blockReason, setBlockReason] = useState('');
  const [blockError, setBlockError] = useState<string | null>(null);
  const [blockSubmitting, setBlockSubmitting] = useState(false);

  const [whatsappDraft, setWhatsappDraft] = useState(studioWhatsApp);
  const [whatsappSaving, setWhatsappSaving] = useState(false);
  const [whatsappSaved, setWhatsappSaved] = useState(false);

  const [showPinForm, setShowPinForm] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinUpdateMsg, setPinUpdateMsg] = useState<string | null>(null);
  const [pinUpdateErr, setPinUpdateErr] = useState<string | null>(null);

  useEffect(() => {
    setWhatsappDraft(studioWhatsApp);
  }, [studioWhatsApp]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) ?? services[0],
    [services, selectedServiceId]
  );

  const slots = useMemo(
    () =>
      getAvailableSlotsForDate(
        selectedDateStr,
        selectedService.durationMinutes,
        busySlots,
        blockedSlots,
        new Date()
      ),
    [selectedDateStr, selectedService.durationMinutes, busySlots, blockedSlots]
  );

  const selectedDaySchedule = useMemo(() => {
    const dt = parseDateStr(selectedDateStr);
    return WEEKLY_SCHEDULE[dt.getDay()];
  }, [selectedDateStr]);

  useEffect(() => {
    if (selectedStartMinutes === null) return;
    const stillAvailable = slots.some(
      (slot) => slot.startMinutes === selectedStartMinutes && slot.available
    );
    if (!stillAvailable) {
      setSelectedStartMinutes(null);
    }
  }, [slots, selectedStartMinutes]);

  const morningSlots = useMemo(
    () => slots.filter((s) => s.period === 'mañana' && s.available),
    [slots]
  );
  const afternoonSlots = useMemo(
    () => slots.filter((s) => s.period === 'tarde' && s.available),
    [slots]
  );

  const selectedSlot = useMemo(
    () => slots.find((s) => s.startMinutes === selectedStartMinutes) ?? null,
    [slots, selectedStartMinutes]
  );

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstOfMonth.getDay() + 6) % 7;

    const cells: Array<{
      dateStr: string | null;
      dayNumber: number | null;
      isOpen: boolean;
      isPast: boolean;
      isSunday: boolean;
      isTuesday: boolean;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({
        dateStr: null,
        dayNumber: null,
        isOpen: false,
        isPast: false,
        isSunday: false,
        isTuesday: false,
      });
    }

    const maxFutureDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + 45
    );
    const maxFutureStr = toDateStr(maxFutureDate);

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(day)}`;
      const dt = new Date(viewYear, viewMonth, day);
      const dow = dt.getDay();
      const schedule = WEEKLY_SCHEDULE[dow];
      const isPast = dateStr < todayStr || dateStr > maxFutureStr;

      cells.push({
        dateStr,
        dayNumber: day,
        isOpen: schedule.isOpen && !isPast,
        isPast,
        isSunday: dow === 0,
        isTuesday: dow === 2,
      });
    }

    return cells;
  }, [viewYear, viewMonth, today, todayStr]);

  const canGoPrevMonth =
    viewYear > today.getFullYear() ||
    (viewYear === today.getFullYear() && viewMonth > today.getMonth());

  const maxDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 45);
  const canGoNextMonth =
    viewYear < maxDate.getFullYear() ||
    (viewYear === maxDate.getFullYear() && viewMonth < maxDate.getMonth());

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNextMonth) return;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleBookingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedSlot || !selectedSlot.available) {
      setFormError('Selecciona un horario disponible.');
      return;
    }

    const trimmedName = clientName.trim();
    const digitsOnly = clientPhone.replace(/\D/g, '');

    if (trimmedName.length < 2) {
      setFormError('Ingresa tu nombre completo.');
      return;
    }

    if (digitsOnly.length < 8) {
      setFormError('Ingresa un teléfono válido de al menos 8 dígitos.');
      return;
    }

    const freshSlots = getAvailableSlotsForDate(
      selectedDateStr,
      selectedService.durationMinutes,
      busySlots,
      blockedSlots,
      new Date()
    );
    const freshTarget = freshSlots.find(
      (s) => s.startMinutes === selectedSlot.startMinutes && s.available
    );
    if (!freshTarget) {
      setFormError('Este horario ya no está disponible. Elige otro.');
      setSelectedStartMinutes(null);
      return;
    }

    setIsSubmittingBooking(true);
    try {
      const created = await onCreateAppointment({
        serviceId: selectedService.id,
        dateStr: selectedDateStr,
        startMinutes: freshTarget.startMinutes,
        clientName: trimmedName,
        clientPhone: clientPhone.trim(),
        notes: notes.trim() || undefined,
      });
      setConfirmedAppointment(created);
      setSelectedStartMinutes(null);
      setNotes('');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo confirmar la cita.';
      setFormError(message);
      if (message.toLowerCase().includes('horario')) {
        setSelectedStartMinutes(null);
      }
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const handleCopySummary = async () => {
    if (!confirmedAppointment) return;
    const summaryText = [
      `${STUDIO_INFO.name} — Reserva Confirmada`,
      `Código: ${confirmedAppointment.code}`,
      `Servicio: ${confirmedAppointment.serviceName} (${formatDuration(confirmedAppointment.durationMinutes)})`,
      `Fecha: ${formatSpanishDateLong(confirmedAppointment.dateStr)}`,
      `Horario: ${formatMinutesTo12h(confirmedAppointment.startMinutes)} – ${formatMinutesTo12h(confirmedAppointment.endMinutes)}`,
      `Cliente: ${confirmedAppointment.clientName} (${confirmedAppointment.clientPhone})`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleLookupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = lookupQuery.trim();
    setHasSearched(true);
    setLookupError(null);
    if (!q) {
      setLookupResults([]);
      return;
    }

    setLookupLoading(true);
    try {
      const found = await lookupAppointmentsApi(q);
      setLookupResults(found);
    } catch (err) {
      setLookupResults([]);
      setLookupError(
        err instanceof Error ? err.message : 'No se pudo buscar tu cita.'
      );
    } finally {
      setLookupLoading(false);
    }
  };

  const handleClientCancel = async (appt: Appointment) => {
    setCancellingId(appt.id);
    setLookupError(null);
    try {
      const updated = await onClientCancelAppointment(appt.id, appt.code);
      setLookupResults((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : 'No se pudo cancelar la cita.'
      );
    } finally {
      setCancellingId(null);
    }
  };

  const handleAdminLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPinError(null);
    const trimmed = pinInput.trim();
    if (!trimmed) {
      setPinError('Ingresa tu PIN.');
      return;
    }
    setPinLoading(true);
    try {
      await onAdminLogin(trimmed);
      setPinInput('');
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'PIN incorrecto.');
    } finally {
      setPinLoading(false);
    }
  };

  const handleSaveWhatsApp = async (e: FormEvent) => {
    e.preventDefault();
    setWhatsappSaving(true);
    setWhatsappSaved(false);
    try {
      await onUpdateAdminSettings({ studioWhatsApp: whatsappDraft.trim() });
      setWhatsappSaved(true);
      setTimeout(() => setWhatsappSaved(false), 2500);
    } finally {
      setWhatsappSaving(false);
    }
  };

  const handleChangePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPinUpdateMsg(null);
    setPinUpdateErr(null);
    if (!currentPin.trim() || newPin.trim().length < 4) {
      setPinUpdateErr('El nuevo PIN debe tener al menos 4 caracteres.');
      return;
    }
    setPinSaving(true);
    try {
      await onUpdateAdminSettings({
        currentPin: currentPin.trim(),
        newPin: newPin.trim(),
      });
      setCurrentPin('');
      setNewPin('');
      setPinUpdateMsg('PIN actualizado correctamente.');
      setShowPinForm(false);
    } catch (err) {
      setPinUpdateErr(
        err instanceof Error ? err.message : 'No se pudo cambiar el PIN.'
      );
    } finally {
      setPinSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: AppointmentStatus) => {
    setUpdatingApptId(id);
    try {
      await onUpdateAppointmentStatus(id, status);
    } finally {
      setUpdatingApptId(null);
    }
  };

  const sortedAgenda = useMemo(() => {
    const q = agendaSearch.trim().toLowerCase();
    return appointments
      .filter((a) => {
        if (statusFilter !== 'todas' && a.status !== statusFilter) return false;
        if (!q) return true;
        return (
          a.clientName.toLowerCase().includes(q) ||
          a.clientPhone.toLowerCase().includes(q) ||
          a.code.toLowerCase().includes(q) ||
          a.serviceName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        `${a.dateStr}-${String(a.startMinutes).padStart(4, '0')}`.localeCompare(
          `${b.dateStr}-${String(b.startMinutes).padStart(4, '0')}`
        )
      );
  }, [appointments, statusFilter, agendaSearch]);

  const kpis = useMemo(() => {
    const todayCount = appointments.filter(
      (a) => a.dateStr === todayStr && a.status !== 'cancelada'
    ).length;
    const confirmedCount = appointments.filter(
      (a) => a.status === 'confirmada'
    ).length;
    const completedCount = appointments.filter(
      (a) => a.status === 'completada'
    ).length;
    const blockedCount = blockedSlots.length;
    return { todayCount, confirmedCount, completedCount, blockedCount };
  }, [appointments, blockedSlots.length, todayStr]);

  const handleAddBlock = async (e: FormEvent) => {
    e.preventDefault();
    setBlockError(null);

    const targetDate = parseDateStr(blockDateStr);
    const sched = WEEKLY_SCHEDULE[targetDate.getDay()];
    if (!sched.isOpen) {
      setBlockError('Los martes ya está cerrado.');
      return;
    }

    let startMins = 10 * 60;
    let endMins = 20 * 60;

    if (blockMode === 'rango') {
      const [sh, sm] = blockStartHour.split(':').map(Number);
      const [eh, em] = blockEndHour.split(':').map(Number);
      startMins = sh * 60 + sm;
      endMins = eh * 60 + em;
      if (endMins <= startMins) {
        setBlockError('La hora final debe ser mayor a la inicial.');
        return;
      }
    }

    setBlockSubmitting(true);
    try {
      await onAddBlockedSlot({
        dateStr: blockDateStr,
        startMinutes: startMins,
        endMinutes: endMins,
        reason: blockReason.trim() || 'Bloqueo de agenda',
      });
      setBlockReason('');
    } catch (err) {
      setBlockError(
        err instanceof Error ? err.message : 'No se pudo guardar el bloqueo.'
      );
    } finally {
      setBlockSubmitting(false);
    }
  };

  const statusLabel = (status: AppointmentStatus) => {
    if (status === 'confirmada') return 'Confirmada';
    if (status === 'completada') return 'Completada';
    return 'Cancelada';
  };

  return (
    <section
      id="reservar"
      className="border-b border-white/10 bg-[#0E0E11] py-12 md:py-16"
    >
      <div className="mx-auto max-w-6xl px-6">
        {/* Encabezado de Hoja 2 con pestañas */}
        <div className="flex flex-col gap-5 border-b border-white/10 pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wider text-[#D4A853] uppercase">
              Citas en Línea
            </p>
            <h2 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-[#F4F3EF]">
              {activeTab === 'reservar'
                ? 'Agenda tu horario'
                : activeTab === 'cliente'
                ? 'Consulta o cancela tu cita'
                : 'Agenda del estudio'}
            </h2>
          </div>

          <div className="inline-flex rounded-lg border border-white/10 bg-[#141417] p-1 self-start">
            <button
              type="button"
              onClick={() => onChangeTab('reservar')}
              className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'reservar'
                  ? 'bg-[#D4A853] text-[#0B0B0D]'
                  : 'text-zinc-400 hover:text-[#F4F3EF]'
              }`}
            >
              Reservar
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('cliente')}
              className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'cliente'
                  ? 'bg-[#D4A853] text-[#0B0B0D]'
                  : 'text-zinc-400 hover:text-[#F4F3EF]'
              }`}
            >
              Mi Cita
            </button>
            <button
              type="button"
              onClick={() => onChangeTab('barbero')}
              className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'barbero'
                  ? 'bg-[#D4A853] text-[#0B0B0D]'
                  : 'text-zinc-400 hover:text-[#F4F3EF]'
              }`}
            >
              {isAdminAuthenticated ? `Agenda (${kpis.confirmedCount})` : 'Agenda'}
            </button>
          </div>
        </div>

        {/* Vista 1: Reservar */}
        {activeTab === 'reservar' && (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
            {/* Izquierda: Servicio + Fecha + Horarios */}
            <div className="space-y-6 lg:col-span-7">
              {/* 1. Servicio */}
              <div>
                <h3 className="mb-2.5 text-xs font-medium text-zinc-400 uppercase tracking-wider">
                  01. Servicio
                </h3>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {services.map((srv) => {
                    const active = srv.id === selectedService.id;
                    return (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => {
                          onSelectService(srv.id);
                          if (confirmedAppointment) setConfirmedAppointment(null);
                        }}
                        className={`flex items-center justify-between rounded-md border px-3.5 py-3 text-left transition-colors duration-150 ${
                          active
                            ? 'border-[#D4A853] bg-[#D4A853]/10 text-[#F4F3EF]'
                            : 'border-white/10 bg-[#141417] text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <span className="font-display text-sm font-semibold">
                          {srv.name}
                        </span>
                        <span className="font-mono text-xs text-[#D4A853] tabular-nums">
                          {formatDuration(srv.durationMinutes)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2 y 3: Calendario + Horarios lado a lado en escritorio */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
                {/* Calendario */}
                <div className="md:col-span-6">
                  <h3 className="mb-2.5 text-xs font-medium text-zinc-400 uppercase tracking-wider">
                    02. Fecha
                  </h3>
                  <div className="rounded-lg border border-white/10 bg-[#141417] p-4">
                    <div className="flex items-center justify-between pb-3 border-b border-white/10">
                      <span className="font-display text-base font-semibold text-[#F4F3EF]">
                        {MONTH_NAMES_ES[viewMonth]} {viewYear}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handlePrevMonth}
                          disabled={!canGoPrevMonth}
                          aria-label="Mes anterior"
                          className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/10 text-zinc-300 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleNextMonth}
                          disabled={!canGoNextMonth}
                          aria-label="Mes siguiente"
                          className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/10 text-zinc-300 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-7 gap-1 text-center">
                      {DAY_HEADERS_CALENDAR.map((header) => (
                        <div
                          key={header}
                          className={`py-1 text-[11px] font-medium ${
                            header === 'Mar' ? 'text-zinc-600' : 'text-zinc-400'
                          }`}
                        >
                          {header}
                        </div>
                      ))}

                      {calendarDays.map((cell, idx) => {
                        if (!cell.dateStr || cell.dayNumber === null) {
                          return <div key={`empty-${idx}`} className="h-9" />;
                        }

                        const isSelected = cell.dateStr === selectedDateStr;
                        const isToday = cell.dateStr === todayStr;

                        return (
                          <button
                            key={cell.dateStr}
                            type="button"
                            disabled={!cell.isOpen}
                            onClick={() => {
                              setSelectedDateStr(cell.dateStr!);
                              if (confirmedAppointment) setConfirmedAppointment(null);
                            }}
                            title={
                              cell.isTuesday
                                ? 'Martes cerrado'
                                : cell.isPast
                                ? 'No disponible'
                                : selectedDaySchedule.displayHours
                            }
                            className={`relative flex h-9 flex-col items-center justify-center rounded text-xs font-medium tabular-nums transition-colors ${
                              isSelected
                                ? 'bg-[#D4A853] font-semibold text-[#0B0B0D]'
                                : cell.isOpen
                                ? 'bg-[#1A1A1F] text-[#F4F3EF] hover:border hover:border-[#D4A853]/50'
                                : 'cursor-not-allowed text-zinc-600 line-through decoration-zinc-700'
                            }`}
                          >
                            <span>{cell.dayNumber}</span>
                            {isToday && !isSelected && (
                              <span className="mt-0.5 h-1 w-1 rounded-full bg-[#D4A853]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Horarios disponibles */}
                <div className="md:col-span-6">
                  <div className="mb-2.5 flex items-baseline justify-between gap-2">
                    <h3 className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
                      03. Horario
                    </h3>
                    <span className="text-xs text-zinc-400 truncate">
                      {formatSpanishDateShort(selectedDateStr)}
                    </span>
                  </div>

                  <div className="rounded-lg border border-white/10 bg-[#141417] p-4 space-y-4">
                    {morningSlots.length === 0 && afternoonSlots.length === 0 ? (
                      <p className="py-6 text-center text-xs text-zinc-400">
                        No quedan horarios disponibles para esta fecha.
                      </p>
                    ) : (
                      <>
                        {morningSlots.length > 0 && (
                          <div>
                            <p className="mb-2 text-[11px] font-medium text-zinc-400">
                              {selectedDaySchedule.dayOfWeek === 0
                                ? '10:00 AM – 3:00 PM'
                                : 'Mañana · 10:00 AM – 1:00 PM'}
                            </p>
                            <div className="grid grid-cols-3 gap-1.5">
                              {morningSlots.map((slot) => {
                                const active =
                                  selectedStartMinutes === slot.startMinutes;
                                return (
                                  <button
                                    key={slot.startMinutes}
                                    type="button"
                                    onClick={() => {
                                      setSelectedStartMinutes(slot.startMinutes);
                                      setFormError(null);
                                      if (confirmedAppointment)
                                        setConfirmedAppointment(null);
                                    }}
                                    className={`rounded border px-2 py-2 text-center font-mono text-[11px] font-medium tabular-nums transition-colors whitespace-nowrap ${
                                      active
                                        ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0B0D] font-semibold'
                                        : 'border-white/10 bg-[#1A1A1F] text-[#F4F3EF] hover:border-[#D4A853]/60'
                                    }`}
                                  >
                                    {slot.startLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {afternoonSlots.length > 0 && (
                          <div
                            className={
                              morningSlots.length > 0
                                ? 'border-t border-white/10 pt-3'
                                : ''
                            }
                          >
                            <p className="mb-2 text-[11px] font-medium text-zinc-400">
                              {selectedDaySchedule.dayOfWeek === 0
                                ? 'Tarde (hasta 3:00 PM)'
                                : 'Tarde · 2:00 PM – 8:00 PM'}
                            </p>
                            <div className="grid grid-cols-3 gap-1.5">
                              {afternoonSlots.map((slot) => {
                                const active =
                                  selectedStartMinutes === slot.startMinutes;
                                return (
                                  <button
                                    key={slot.startMinutes}
                                    type="button"
                                    onClick={() => {
                                      setSelectedStartMinutes(slot.startMinutes);
                                      setFormError(null);
                                      if (confirmedAppointment)
                                        setConfirmedAppointment(null);
                                    }}
                                    className={`rounded border px-2 py-2 text-center font-mono text-[11px] font-medium tabular-nums transition-colors whitespace-nowrap ${
                                      active
                                        ? 'border-[#D4A853] bg-[#D4A853] text-[#0B0B0D] font-semibold'
                                        : 'border-white/10 bg-[#1A1A1F] text-[#F4F3EF] hover:border-[#D4A853]/60'
                                    }`}
                                  >
                                    {slot.startLabel}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Derecha: Resumen y confirmación */}
            <div className="lg:col-span-5">
              <div className="rounded-lg border border-white/10 bg-[#141417] p-6">
                {confirmedAppointment ? (
                  <div className="space-y-5">
                    <div className="flex items-start justify-between border-b border-white/10 pb-4">
                      <div>
                        <p className="text-xs font-medium tracking-wider text-[#D4A853] uppercase">
                          Reserva Confirmada
                        </p>
                        <h3 className="mt-1 font-display text-2xl font-semibold text-[#F4F3EF]">
                          Te esperamos
                        </h3>
                      </div>
                      <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#D4A853]/40 bg-[#D4A853]/15 text-[#D4A853]">
                        <Check className="h-4 w-4" />
                      </div>
                    </div>

                    <div className="space-y-2.5 rounded-md border border-white/10 bg-[#0B0B0D] p-4 text-xs">
                      <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                        <span className="text-zinc-400">Código</span>
                        <span className="font-mono text-sm font-semibold text-[#D4A853] tabular-nums">
                          {confirmedAppointment.code}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Servicio</span>
                        <span className="font-medium text-[#F4F3EF]">
                          {confirmedAppointment.serviceName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Fecha</span>
                        <span className="font-medium text-[#F4F3EF]">
                          {formatSpanishDateLong(confirmedAppointment.dateStr)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Horario</span>
                        <span className="font-mono font-medium text-[#F4F3EF] tabular-nums">
                          {formatMinutesTo12h(confirmedAppointment.startMinutes)} –{' '}
                          {formatMinutesTo12h(confirmedAppointment.endMinutes)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Cliente</span>
                        <span className="font-medium text-[#F4F3EF]">
                          {confirmedAppointment.clientName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-white/10 pt-2.5">
                        <span className="text-zinc-400">Reserva de cita</span>
                        <span className="font-mono font-medium text-[#D4A853] tabular-nums">
                          S/ 10
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <a
                        href={buildWhatsAppUrl(
                          studioWhatsApp,
                          buildBarberWhatsAppMessage(confirmedAppointment)
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-md bg-[#D4A853] px-3 py-2.5 text-xs font-semibold text-[#0B0B0D] transition-colors hover:bg-[#E0B96B] whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>WhatsApp al Barbero</span>
                      </a>

                      <a
                        href={buildWhatsAppUrl(
                          confirmedAppointment.clientPhone,
                          buildClientReminderMessage(confirmedAppointment)
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-md border border-[#D4A853]/50 bg-[#D4A853]/10 px-3 py-2.5 text-xs font-semibold text-[#F4F3EF] transition-colors hover:bg-[#D4A853]/20 whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-[#D4A853]" />
                        <span>Recordatorio Cliente</span>
                      </a>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <a
                        href={buildGoogleCalendarUrl(confirmedAppointment)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 px-3 py-2 text-xs font-medium text-[#F4F3EF] hover:bg-white/5 whitespace-nowrap"
                      >
                        <CalendarIcon className="h-3.5 w-3.5 text-[#D4A853]" />
                        <span>Google Calendar</span>
                      </a>

                      <button
                        type="button"
                        onClick={() => downloadICSInvite(confirmedAppointment)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 px-3 py-2 text-xs font-medium text-[#F4F3EF] hover:bg-white/5 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Archivo .ics</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCopySummary}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md border border-white/15 px-3 py-2 text-xs font-medium text-[#F4F3EF] hover:bg-white/5 whitespace-nowrap"
                      >
                        {copiedSummary ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#D4A853]" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setConfirmedAppointment(null);
                        setFormError(null);
                        setCopiedSummary(false);
                      }}
                      className="inline-flex w-full items-center justify-center gap-2 pt-1 text-xs text-zinc-400 hover:text-[#F4F3EF]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Agendar otra cita</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleBookingSubmit} className="space-y-4" noValidate>
                    <div className="flex items-baseline justify-between border-b border-white/10 pb-3.5">
                      <h3 className="font-display text-xl font-semibold text-[#F4F3EF]">
                        {selectedService.name}
                      </h3>
                      <span className="font-mono text-xs text-[#D4A853] tabular-nums">
                        {formatDuration(selectedService.durationMinutes)}
                      </span>
                    </div>

                    <div className="space-y-2 rounded-md border border-white/10 bg-[#0B0B0D] p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-zinc-400">
                          <CalendarIcon className="h-3.5 w-3.5 text-[#D4A853]" />
                          Fecha
                        </span>
                        <span className="font-medium text-[#F4F3EF]">
                          {formatSpanishDateLong(selectedDateStr)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-zinc-400">
                          <Clock className="h-3.5 w-3.5 text-[#D4A853]" />
                          Horario
                        </span>
                        <span className="font-mono font-medium text-[#F4F3EF] tabular-nums">
                          {selectedSlot
                            ? `${selectedSlot.startLabel} – ${selectedSlot.endLabel}`
                            : 'Elige una hora'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="booking-name"
                          className="block text-xs font-medium text-zinc-300"
                        >
                          Nombre completo *
                        </label>
                        <input
                          id="booking-name"
                          type="text"
                          required
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder="Tu nombre"
                          className="mt-1 w-full rounded-md border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="booking-phone"
                          className="block text-xs font-medium text-zinc-300"
                        >
                          Teléfono / WhatsApp *
                        </label>
                        <input
                          id="booking-phone"
                          type="tel"
                          required
                          value={clientPhone}
                          onChange={(e) => setClientPhone(e.target.value)}
                          placeholder="Ej. 55 4182 9040"
                          className="mt-1 w-full rounded-md border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none tabular-nums"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="booking-notes"
                          className="block text-xs font-medium text-zinc-300"
                        >
                          Notas (opcional)
                        </label>
                        <input
                          id="booking-notes"
                          type="text"
                          value={notes}
                          onChange={(e) => setNotes(e.target.value)}
                          placeholder="Ej. Mid fade, barba al 2"
                          className="mt-1 w-full rounded-md border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                        />
                      </div>
                    </div>

                    {formError && (
                      <div
                        role="alert"
                        className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                      >
                        {formError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={!selectedSlot || isSubmittingBooking}
                      className="w-full rounded-md bg-[#D4A853] px-5 py-2.5 text-sm font-semibold text-[#0B0B0D] transition-colors hover:bg-[#E0B96B] disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
                    >
                      {isSubmittingBooking
                        ? 'Confirmando...'
                        : selectedSlot
                        ? `Confirmar · ${selectedSlot.startLabel}`
                        : 'Elige un horario'}
                    </button>

                    <p className="text-center text-xs text-zinc-400">
                      Reserva de cita:{' '}
                      <span className="font-mono font-medium text-[#D4A853] tabular-nums">
                        S/ 10
                      </span>
                    </p>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Vista 2: Mi Cita */}
        {activeTab === 'cliente' && (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <form
                onSubmit={handleLookupSubmit}
                className="rounded-lg border border-white/10 bg-[#141417] p-6 space-y-4"
              >
                <h3 className="font-display text-lg font-semibold text-[#F4F3EF]">
                  Buscar reserva
                </h3>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={lookupQuery}
                    onChange={(e) => setLookupQuery(e.target.value)}
                    placeholder="Código ELG-XXXX o teléfono (mín. 6 dígitos)"
                    className="w-full rounded-md border border-white/15 bg-[#0B0B0D] py-2.5 pr-4 pl-10 text-sm text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                  />
                </div>
                {lookupError && (
                  <p className="text-xs text-red-300">{lookupError}</p>
                )}
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="w-full rounded-md bg-[#D4A853] px-4 py-2.5 text-xs font-semibold text-[#0B0B0D] hover:bg-[#E0B96B] disabled:opacity-60"
                >
                  {lookupLoading ? 'Buscando...' : 'Buscar cita'}
                </button>
              </form>
            </div>

            <div className="lg:col-span-7">
              {!hasSearched ? (
                <div className="flex min-h-[180px] items-center justify-center rounded-lg border border-white/10 bg-[#141417] p-8 text-center">
                  <p className="text-xs text-zinc-400">
                    Ingresa tu código ELG-XXXX o al menos 6 dígitos de tu teléfono para consultar o cancelar tu cita.
                  </p>
                </div>
              ) : lookupLoading ? (
                <div className="flex min-h-[180px] items-center justify-center rounded-lg border border-white/10 bg-[#141417] p-8 text-center">
                  <p className="text-xs text-zinc-400">Buscando reservas...</p>
                </div>
              ) : lookupResults.length === 0 ? (
                <div className="flex min-h-[180px] items-center justify-center rounded-lg border border-white/10 bg-[#141417] p-8 text-center">
                  <p className="text-xs text-zinc-400">
                    {lookupError || `Sin coincidencias para "${lookupQuery}".`}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {lookupResults.map((appt) => (
                    <div
                      key={appt.id}
                      className="rounded-lg border border-white/10 bg-[#141417] p-5"
                    >
                      <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs text-zinc-400 tabular-nums">
                            <span className="font-mono font-semibold text-[#D4A853]">
                              {appt.code}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{statusLabel(appt.status)}</span>
                          </div>
                          <h4 className="mt-1 font-display text-lg font-semibold text-[#F4F3EF]">
                            {appt.serviceName}
                          </h4>
                        </div>
                        <span className="font-mono text-xs text-zinc-400 tabular-nums">
                          {formatDuration(appt.durationMinutes)}
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-1.5 text-xs text-zinc-300 sm:grid-cols-2">
                        <div>{formatSpanishDateLong(appt.dateStr)}</div>
                        <div className="font-mono tabular-nums">
                          {formatMinutesTo12h(appt.startMinutes)} –{' '}
                          {formatMinutesTo12h(appt.endMinutes)}
                        </div>
                        <div>{appt.clientName}</div>
                        <div className="tabular-nums">{appt.clientPhone}</div>
                      </div>

                      {appt.status === 'confirmada' && (
                        <div className="mt-4 flex flex-wrap gap-2.5 border-t border-white/10 pt-3">
                          <a
                            href={buildGoogleCalendarUrl(appt)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded border border-white/15 px-3 py-1.5 text-xs text-[#F4F3EF] hover:bg-white/5"
                          >
                            <CalendarIcon className="h-3.5 w-3.5 text-[#D4A853]" />
                            <span>Google Calendar</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => downloadICSInvite(appt)}
                            className="inline-flex items-center gap-1.5 rounded border border-white/15 px-3 py-1.5 text-xs text-[#F4F3EF] hover:bg-white/5"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Archivo .ics</span>
                          </button>
                          <button
                            type="button"
                            disabled={cancellingId === appt.id}
                            onClick={() => void handleClientCancel(appt)}
                            className="inline-flex items-center gap-1.5 rounded border border-red-500/30 px-3 py-1.5 text-xs text-red-200 hover:bg-red-500/10 disabled:opacity-50"
                          >
                            <CalendarX2 className="h-3.5 w-3.5" />
                            <span>
                              {cancellingId === appt.id
                                ? 'Cancelando...'
                                : 'Cancelar cita'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Vista 3: Agenda Privada del Barbero */}
        {activeTab === 'barbero' && !isAdminAuthenticated && (
          <div className="mt-8 flex justify-center">
            <form
              onSubmit={handleAdminLoginSubmit}
              className="w-full max-w-md rounded-lg border border-white/10 bg-[#141417] p-6 space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#D4A853]/40 bg-[#D4A853]/10 text-[#D4A853]">
                  <Lock className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#F4F3EF]">
                    Panel privado del estudio
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Acceso exclusivo para revisar y gestionar reservas.
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="barber-pin-input"
                  className="block text-xs font-medium text-zinc-300"
                >
                  PIN de acceso
                </label>
                <input
                  id="barber-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Ingresa tu PIN"
                  className="mt-1.5 w-full rounded-md border border-white/15 bg-[#0B0B0D] px-3 py-2 text-sm text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                />
              </div>

              {pinError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
                >
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                disabled={pinLoading}
                className="w-full rounded-md bg-[#D4A853] px-4 py-2.5 text-xs font-semibold text-[#0B0B0D] hover:bg-[#E0B96B] disabled:opacity-60"
              >
                {pinLoading ? 'Verificando...' : 'Entrar a la agenda'}
              </button>
            </form>
          </div>
        )}

        {activeTab === 'barbero' && isAdminAuthenticated && (
          <div className="mt-8 space-y-6">
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => void onAdminLogout()}
                className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-[#141417] px-3 py-1.5 text-xs text-zinc-300 hover:border-white/30 hover:text-[#F4F3EF]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 md:grid-cols-4">
              <div className="bg-[#141417] p-4">
                <p className="text-xs text-zinc-400">Hoy</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#F4F3EF] tabular-nums">
                  {kpis.todayCount}
                </p>
              </div>
              <div className="bg-[#141417] p-4">
                <p className="text-xs text-zinc-400">Confirmadas</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#D4A853] tabular-nums">
                  {kpis.confirmedCount}
                </p>
              </div>
              <div className="bg-[#141417] p-4">
                <p className="text-xs text-zinc-400">Completadas</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#F4F3EF] tabular-nums">
                  {kpis.completedCount}
                </p>
              </div>
              <div className="bg-[#141417] p-4">
                <p className="text-xs text-zinc-400">Bloqueos</p>
                <p className="mt-1 font-mono text-xl font-semibold text-[#F4F3EF] tabular-nums">
                  {kpis.blockedCount}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1 rounded-md border border-white/10 bg-[#141417] p-1">
                    {(
                      [
                        { id: 'todas', label: 'Todas' },
                        { id: 'confirmada', label: 'Confirmadas' },
                        { id: 'completada', label: 'Completadas' },
                        { id: 'cancelada', label: 'Canceladas' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusFilter(tab.id)}
                        className={`rounded px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                          statusFilter === tab.id
                            ? 'bg-white/10 text-[#F4F3EF]'
                            : 'text-zinc-400 hover:text-[#F4F3EF]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={agendaSearch}
                    onChange={(e) => setAgendaSearch(e.target.value)}
                    placeholder="Buscar cliente o código..."
                    className="rounded-md border border-white/15 bg-[#141417] px-3 py-1.5 text-xs text-[#F4F3EF] placeholder:text-zinc-500 focus:border-[#D4A853] focus:outline-none"
                  />
                </div>

                {sortedAgenda.length === 0 ? (
                  <div className="rounded-lg border border-white/10 bg-[#141417] p-8 text-center">
                    <p className="text-xs text-zinc-400">
                      No hay citas registradas en esta vista.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-white/10 overflow-hidden rounded-lg border border-white/10 bg-[#141417]">
                    {sortedAgenda.map((appt) => (
                      <div key={appt.id} className="p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 tabular-nums">
                              <span className="font-mono text-[#D4A853]">
                                {appt.code}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatSpanishDateShort(appt.dateStr)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-zinc-200">
                                {formatMinutesTo12h(appt.startMinutes)} –{' '}
                                {formatMinutesTo12h(appt.endMinutes)}
                              </span>
                            </div>
                            <p className="mt-1 text-sm font-semibold text-[#F4F3EF]">
                              {appt.clientName}{' '}
                              <span className="text-xs font-normal text-zinc-400 tabular-nums">
                                ({appt.clientPhone})
                              </span>
                            </p>
                            <p className="mt-0.5 text-xs text-zinc-400 tabular-nums">
                              {appt.serviceName} · {formatDuration(appt.durationMinutes)}
                              {appt.notes ? ` · ${appt.notes}` : ''}
                            </p>
                          </div>

                          <span
                            className={`text-xs font-medium ${
                              appt.status === 'confirmada'
                                ? 'text-[#D4A853]'
                                : appt.status === 'completada'
                                ? 'text-emerald-300'
                                : 'text-zinc-500'
                            }`}
                          >
                            {statusLabel(appt.status)}
                          </span>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                          {appt.status === 'confirmada' ? (
                            <>
                              <a
                                href={buildGoogleCalendarUrl(appt)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded border border-white/15 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/5"
                              >
                                <CalendarIcon className="h-3.5 w-3.5 text-[#D4A853]" />
                                <span>Google Calendar</span>
                              </a>
                              <a
                                href={buildWhatsAppUrl(
                                  appt.clientPhone,
                                  buildClientReminderMessage(appt)
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded border border-[#D4A853]/40 px-2.5 py-1 text-xs text-[#D4A853] hover:bg-[#D4A853]/10"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>Recordatorio</span>
                              </a>
                              <button
                                type="button"
                                disabled={updatingApptId === appt.id}
                                onClick={() =>
                                  void handleStatusChange(appt.id, 'completada')
                                }
                                className="inline-flex items-center gap-1.5 rounded border border-emerald-500/30 px-2.5 py-1 text-xs text-emerald-200 hover:bg-emerald-500/10 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Completar</span>
                              </button>
                              <button
                                type="button"
                                disabled={updatingApptId === appt.id}
                                onClick={() =>
                                  void handleStatusChange(appt.id, 'cancelada')
                                }
                                className="inline-flex items-center gap-1.5 rounded border border-red-500/30 px-2.5 py-1 text-xs text-red-200 hover:bg-red-500/10 disabled:opacity-50"
                              >
                                <CalendarX2 className="h-3.5 w-3.5" />
                                <span>Cancelar</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={updatingApptId === appt.id}
                              onClick={() =>
                                void handleStatusChange(appt.id, 'confirmada')
                              }
                              className="inline-flex items-center gap-1.5 rounded border border-white/15 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/5 disabled:opacity-50"
                            >
                              <span>Reactivar</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-5 lg:col-span-5">
                {/* Bloquear horarios */}
                <form
                  onSubmit={handleAddBlock}
                  className="rounded-lg border border-white/10 bg-[#141417] p-5 space-y-3"
                >
                  <h3 className="font-display text-base font-semibold text-[#F4F3EF]">
                    Bloquear horario o día
                  </h3>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-zinc-400">Fecha</label>
                      <input
                        type="date"
                        value={blockDateStr}
                        min={todayStr}
                        onChange={(e) => setBlockDateStr(e.target.value)}
                        className="mt-1 w-full rounded border border-white/15 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F4F3EF] tabular-nums focus:border-[#D4A853] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-zinc-400">Tipo</label>
                      <select
                        value={blockMode}
                        onChange={(e) =>
                          setBlockMode(e.target.value as 'rango' | 'dia_completo')
                        }
                        className="mt-1 w-full rounded border border-white/15 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F4F3EF] focus:border-[#D4A853] focus:outline-none"
                      >
                        <option value="rango">Rango</option>
                        <option value="dia_completo">Todo el día</option>
                      </select>
                    </div>
                  </div>

                  {blockMode === 'rango' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-zinc-400">Desde</label>
                        <input
                          type="time"
                          value={blockStartHour}
                          onChange={(e) => setBlockStartHour(e.target.value)}
                          className="mt-1 w-full rounded border border-white/15 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F4F3EF] tabular-nums focus:border-[#D4A853] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400">Hasta</label>
                        <input
                          type="time"
                          value={blockEndHour}
                          onChange={(e) => setBlockEndHour(e.target.value)}
                          className="mt-1 w-full rounded border border-white/15 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F4F3EF] tabular-nums focus:border-[#D4A853] focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="Motivo (opcional)"
                    className="w-full rounded border border-white/15 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                  />

                  {blockError && (
                    <p className="text-xs text-red-300">{blockError}</p>
                  )}

                  <button
                    type="submit"
                    disabled={blockSubmitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#F4F3EF] hover:bg-white/10 disabled:opacity-50"
                  >
                    <Ban className="h-3.5 w-3.5 text-[#D4A853]" />
                    <span>{blockSubmitting ? 'Guardando...' : 'Bloquear'}</span>
                  </button>

                  {blockedSlots.length > 0 && (
                    <div className="border-t border-white/10 pt-3 space-y-1.5">
                      {blockedSlots.map((blk) => (
                        <div
                          key={blk.id}
                          className="flex items-center justify-between gap-2 rounded border border-white/10 bg-[#0B0B0D] px-2.5 py-1.5 text-xs"
                        >
                          <span className="truncate text-zinc-300 tabular-nums">
                            {formatSpanishDateShort(blk.dateStr)} ·{' '}
                            {formatMinutesTo12h(blk.startMinutes)}–
                            {formatMinutesTo12h(blk.endMinutes)}
                          </span>
                          <button
                            type="button"
                            onClick={() => void onRemoveBlockedSlot(blk.id)}
                            aria-label="Eliminar bloqueo"
                            className="p-1 text-zinc-400 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </form>

                {/* WhatsApp del estudio, duración de servicios y PIN */}
                <div className="rounded-lg border border-white/10 bg-[#141417] p-5 space-y-4">
                  <form onSubmit={handleSaveWhatsApp} className="space-y-2">
                    <label
                      htmlFor="studio-whatsapp-input"
                      className="block font-display text-base font-semibold text-[#F4F3EF]"
                    >
                      WhatsApp del barbero
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="studio-whatsapp-input"
                        type="tel"
                        value={whatsappDraft}
                        onChange={(e) => setWhatsappDraft(e.target.value)}
                        placeholder="Ej. +52 55 4182 9040"
                        className="w-full rounded border border-white/15 bg-[#0B0B0D] px-3 py-2 text-xs text-[#F4F3EF] tabular-nums placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={whatsappSaving}
                        className="rounded border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#F4F3EF] hover:bg-white/10 disabled:opacity-50 whitespace-nowrap"
                      >
                        {whatsappSaving
                          ? '...'
                          : whatsappSaved
                          ? 'Guardado'
                          : 'Guardar'}
                      </button>
                    </div>
                  </form>

                  <div className="border-t border-white/10 pt-3 flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-[#F4F3EF]">
                      Duración de servicios
                    </h3>
                    <button
                      type="button"
                      onClick={() => void onResetServices()}
                      className="text-xs text-zinc-400 hover:text-[#D4A853]"
                    >
                      Restablecer
                    </button>
                  </div>

                  <div className="space-y-2">
                    {services.map((srv) => {
                      const def = DEFAULT_SERVICES.find((d) => d.id === srv.id);
                      return (
                        <div
                          key={srv.id}
                          className="flex items-center justify-between gap-3 rounded border border-white/10 bg-[#0B0B0D] px-3 py-2"
                        >
                          <span className="text-xs font-medium text-[#F4F3EF]">
                            {srv.name}
                          </span>
                          <select
                            value={srv.durationMinutes}
                            onChange={(e) =>
                              void onUpdateService(srv.id, {
                                durationMinutes:
                                  Number(e.target.value) ||
                                  (def?.durationMinutes ?? 45),
                              })
                            }
                            className="rounded border border-white/10 bg-[#141417] px-2 py-1 text-xs text-zinc-200 tabular-nums focus:border-[#D4A853] focus:outline-none"
                          >
                            <option value={30}>30 min</option>
                            <option value={45}>45 min</option>
                            <option value={60}>60 min</option>
                            <option value={75}>1h 15min</option>
                            <option value={90}>1h 30min</option>
                            <option value={120}>2h</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>

                  <div className="border-t border-white/10 pt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-300">
                        Seguridad del panel
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowPinForm((v) => !v);
                          setPinUpdateErr(null);
                          setPinUpdateMsg(null);
                        }}
                        className="text-xs text-[#D4A853] hover:underline"
                      >
                        {showPinForm ? 'Cancelar' : 'Cambiar PIN'}
                      </button>
                    </div>

                    {pinUpdateMsg && (
                      <p className="text-xs text-emerald-300">{pinUpdateMsg}</p>
                    )}

                    {showPinForm && (
                      <form onSubmit={handleChangePinSubmit} className="space-y-2 pt-1">
                        <input
                          type="password"
                          inputMode="numeric"
                          value={currentPin}
                          onChange={(e) => setCurrentPin(e.target.value)}
                          placeholder="PIN actual"
                          className="w-full rounded border border-white/15 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                        />
                        <input
                          type="password"
                          inputMode="numeric"
                          value={newPin}
                          onChange={(e) => setNewPin(e.target.value)}
                          placeholder="Nuevo PIN (mín. 4 dígitos)"
                          className="w-full rounded border border-white/15 bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-[#F4F3EF] placeholder:text-zinc-600 focus:border-[#D4A853] focus:outline-none"
                        />
                        {pinUpdateErr && (
                          <p className="text-xs text-red-300">{pinUpdateErr}</p>
                        )}
                        <button
                          type="submit"
                          disabled={pinSaving}
                          className="w-full rounded border border-[#D4A853]/40 bg-[#D4A853]/10 px-3 py-1.5 text-xs font-semibold text-[#D4A853] hover:bg-[#D4A853]/20 disabled:opacity-50"
                        >
                          {pinSaving ? 'Guardando...' : 'Actualizar PIN'}
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
