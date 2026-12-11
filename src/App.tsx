import { useCallback, useEffect, useState } from 'react';
import BookingHubSection from './components/BookingHubSection';
import Footer from './components/Footer';
import HeroSection from './components/HeroSection';
import Navbar, { type HubTab } from './components/Navbar';
import { DEFAULT_SERVICES } from './data/studioConfig';
import {
  Appointment,
  AppointmentStatus,
  BlockedSlot,
  BusySlot,
  ServiceId,
  ServiceItem,
} from './types/booking';
import {
  addBlockedSlotApi,
  adminLoginApi,
  adminLogoutApi,
  cancelClientAppointmentApi,
  createAppointmentApi,
  fetchAdminOverviewApi,
  fetchPublicStudio,
  removeBlockedSlotApi,
  updateAdminSettingsApi,
  updateAppointmentStatusApi,
  updateServiceDurationApi,
} from './utils/api';

const ADMIN_TOKEN_STORAGE_KEY = 'elegance_admin_token';

function readStoredAdminToken(): string | null {
  try {
    return sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredAdminToken(token: string | null): void {
  try {
    if (token) {
      sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export default function App() {
  const [services, setServices] = useState<ServiceItem[]>(DEFAULT_SERVICES);
  const [selectedServiceId, setSelectedServiceId] = useState<ServiceId>('corte');
  const [activeHubTab, setActiveHubTab] = useState<HubTab>('reservar');
  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([]);
  const [studioWhatsApp, setStudioWhatsApp] = useState<string>('');
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    readStoredAdminToken()
  );
  const [appointments, setAppointments] = useState<Appointment[]>([]);

  const refreshPublicStudio = useCallback(async () => {
    try {
      const data = await fetchPublicStudio();
      setServices(data.services);
      setBlockedSlots(data.blockedSlots);
      setBusySlots(data.busySlots);
      setStudioWhatsApp(data.studioWhatsApp);
    } catch {
      // ignore transient polling errors
    }
  }, []);

  const refreshAdminOverview = useCallback(async (token: string) => {
    try {
      const overview = await fetchAdminOverviewApi(token);
      setAppointments(overview.appointments);
      setBlockedSlots(overview.blockedSlots);
      setServices(overview.services);
      setStudioWhatsApp(overview.studioWhatsApp);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.toLowerCase().includes('sesión') ||
        msg.toLowerCase().includes('expir') ||
        msg.toLowerCase().includes('pin')
      ) {
        writeStoredAdminToken(null);
        setAdminToken(null);
        setAppointments([]);
      }
    }
  }, []);

  useEffect(() => {
    void refreshPublicStudio();
    const onFocus = () => {
      void refreshPublicStudio();
      if (adminToken) {
        void refreshAdminOverview(adminToken);
      }
    };
    window.addEventListener('focus', onFocus);
    const intervalId = window.setInterval(() => {
      void refreshPublicStudio();
      if (adminToken) {
        void refreshAdminOverview(adminToken);
      }
    }, 20000);

    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(intervalId);
    };
  }, [adminToken, refreshAdminOverview, refreshPublicStudio]);

  useEffect(() => {
    writeStoredAdminToken(adminToken);
    if (adminToken) {
      void refreshAdminOverview(adminToken);
    } else {
      setAppointments([]);
    }
  }, [adminToken, refreshAdminOverview]);

  const scrollToHub = (tab: HubTab) => {
    setActiveHubTab(tab);
    const el = document.getElementById('reservar');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSelectServiceAndBook = (serviceId: ServiceId) => {
    setSelectedServiceId(serviceId);
    scrollToHub('reservar');
  };

  const handleCreateAppointment = async (payload: {
    serviceId: ServiceId;
    dateStr: string;
    startMinutes: number;
    clientName: string;
    clientPhone: string;
    notes?: string;
  }): Promise<Appointment> => {
    const created = await createAppointmentApi(payload);
    await refreshPublicStudio();
    if (adminToken) {
      await refreshAdminOverview(adminToken);
    }
    return created;
  };

  const handleClientCancelAppointment = async (
    id: string,
    code: string
  ): Promise<Appointment> => {
    const updated = await cancelClientAppointmentApi(id, code);
    await refreshPublicStudio();
    if (adminToken) {
      await refreshAdminOverview(adminToken);
    }
    return updated;
  };

  const handleAdminLogin = async (pin: string): Promise<void> => {
    const token = await adminLoginApi(pin);
    setAdminToken(token);
    await refreshAdminOverview(token);
  };

  const handleAdminLogout = async (): Promise<void> => {
    if (adminToken) {
      await adminLogoutApi(adminToken);
    }
    writeStoredAdminToken(null);
    setAdminToken(null);
    setAppointments([]);
  };

  const handleUpdateAppointmentStatus = async (
    id: string,
    status: AppointmentStatus
  ): Promise<void> => {
    if (!adminToken) return;
    await updateAppointmentStatusApi(adminToken, id, status);
    await Promise.all([refreshAdminOverview(adminToken), refreshPublicStudio()]);
  };

  const handleAddBlockedSlot = async (payload: {
    dateStr: string;
    startMinutes: number;
    endMinutes: number;
    reason: string;
  }): Promise<void> => {
    if (!adminToken) return;
    await addBlockedSlotApi(adminToken, payload);
    await Promise.all([refreshAdminOverview(adminToken), refreshPublicStudio()]);
  };

  const handleRemoveBlockedSlot = async (id: string): Promise<void> => {
    if (!adminToken) return;
    await removeBlockedSlotApi(adminToken, id);
    await Promise.all([refreshAdminOverview(adminToken), refreshPublicStudio()]);
  };

  const handleUpdateService = async (
    id: ServiceId,
    updates: { durationMinutes: number }
  ): Promise<void> => {
    if (!adminToken) return;
    await updateServiceDurationApi(adminToken, {
      serviceId: id,
      durationMinutes: updates.durationMinutes,
    });
    await Promise.all([refreshAdminOverview(adminToken), refreshPublicStudio()]);
  };

  const handleResetServices = async (): Promise<void> => {
    if (!adminToken) return;
    await updateServiceDurationApi(adminToken, { reset: true });
    await Promise.all([refreshAdminOverview(adminToken), refreshPublicStudio()]);
  };

  const handleUpdateAdminSettings = async (payload: {
    studioWhatsApp?: string;
    currentPin?: string;
    newPin?: string;
  }): Promise<{ studioWhatsApp: string; pinUpdated: boolean }> => {
    if (!adminToken) {
      throw new Error('Sesión privada requerida.');
    }
    const result = await updateAdminSettingsApi(adminToken, payload);
    setStudioWhatsApp(result.studioWhatsApp);
    await refreshPublicStudio();
    return result;
  };

  return (
    <div className="min-h-screen bg-[#0B0B0D] text-[#F4F3EF]">
      <Navbar onNavigateTab={scrollToHub} />

      <main>
        {/* Hoja 1: Estudio, Servicios y Horarios */}
        <HeroSection
          services={services}
          selectedServiceId={selectedServiceId}
          onBookClick={() => scrollToHub('reservar')}
          onSelectService={handleSelectServiceAndBook}
        />

        {/* Hoja 2: Reservas, Mi Cita y Agenda */}
        <BookingHubSection
          activeTab={activeHubTab}
          onChangeTab={setActiveHubTab}
          services={services}
          selectedServiceId={selectedServiceId}
          onSelectService={setSelectedServiceId}
          busySlots={busySlots}
          blockedSlots={blockedSlots}
          appointments={appointments}
          studioWhatsApp={studioWhatsApp}
          isAdminAuthenticated={Boolean(adminToken)}
          onCreateAppointment={handleCreateAppointment}
          onClientCancelAppointment={handleClientCancelAppointment}
          onAdminLogin={handleAdminLogin}
          onAdminLogout={handleAdminLogout}
          onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
          onAddBlockedSlot={handleAddBlockedSlot}
          onRemoveBlockedSlot={handleRemoveBlockedSlot}
          onUpdateService={handleUpdateService}
          onResetServices={handleResetServices}
          onUpdateAdminSettings={handleUpdateAdminSettings}
        />
      </main>

      <Footer />
    </div>
  );
}
