import { ArrowRight, Clock, Scissors } from 'lucide-react';
import { useState } from 'react';
import { STUDIO_INFO } from '../data/studioConfig';
import { ServiceId, ServiceItem } from '../types/booking';
import { formatDuration, getStudioLiveStatus } from '../utils/schedule';

interface HeroSectionProps {
  services: ServiceItem[];
  selectedServiceId: ServiceId;
  onBookClick: () => void;
  onSelectService: (serviceId: ServiceId) => void;
}

export default function HeroSection({
  services,
  selectedServiceId,
  onBookClick,
  onSelectService,
}: HeroSectionProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const now = new Date();
  const liveStatus = getStudioLiveStatus(now);
  const todayDow = now.getDay();

  const compactHours = [
    {
      label: 'Lunes, Miércoles a Sábado',
      hours: '10:00 AM – 1:00 PM · 2:00 PM – 8:00 PM',
      isToday: [1, 3, 4, 5, 6].includes(todayDow),
      closed: false,
    },
    {
      label: 'Domingo',
      hours: '10:00 AM – 3:00 PM',
      isToday: todayDow === 0,
      closed: false,
    },
    {
      label: 'Martes',
      hours: 'Cerrado',
      isToday: todayDow === 2,
      closed: true,
    },
  ];

  return (
    <section
      id="inicio"
      className="border-b border-white/10 bg-[#0B0B0D] py-10 md:py-14"
    >
      <div className="mx-auto max-w-6xl px-6 space-y-10">
        {/* Parte superior: Titular + 1 sola imagen del estudio */}
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-between gap-6 lg:col-span-6 lg:py-2">
            <div className="space-y-4">
              <p className="text-xs font-medium tracking-wider text-[#D4A853] uppercase">
                {STUDIO_INFO.subtitle}
              </p>

              <h1 className="font-display text-[clamp(2.25rem,4.2vw,3.6rem)] font-semibold leading-[1.08] tracking-tight text-[#F4F3EF] text-balance">
                Elegance Studio
              </h1>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onBookClick}
                  className="inline-flex items-center gap-2.5 rounded-md bg-[#D4A853] px-6 py-3 text-sm font-semibold text-[#0B0B0D] transition-colors duration-150 hover:bg-[#E0B96B] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0B0D]"
                >
                  Reserva tu cita
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 pt-4 text-xs text-zinc-400">
              <Clock className="h-3.5 w-3.5 text-[#D4A853]" />
              <span className="font-medium text-[#F4F3EF]">{liveStatus.headline}</span>
              <span aria-hidden="true">·</span>
              <span>{liveStatus.detail}</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-64 w-full overflow-hidden rounded-lg border border-white/10 bg-[#141417] sm:h-80 lg:h-full lg:min-h-[340px]">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/hero_barber_studio_1797015212009.jpg"
                  alt="Interior de Elegance Studio Barbería"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover object-center"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#1A1A1F] to-[#0B0B0D] p-6 text-center">
                  <Scissors className="h-9 w-9 text-[#D4A853]" />
                  <p className="font-display text-lg text-[#F4F3EF]">{STUDIO_INFO.name}</p>
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0B0D]/70 via-transparent to-transparent" />
            </div>
          </div>
        </div>

        {/* Parte inferior de Hoja 1: Servicios (sin imágenes) + Horarios */}
        <div
          id="servicios-horarios"
          className="grid grid-cols-1 gap-6 border-t border-white/10 pt-8 lg:grid-cols-12"
        >
          {/* Servicios */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-medium tracking-wider text-[#D4A853] uppercase">
                Servicios
              </h2>
              <span className="text-xs text-zinc-500">Elige uno para agendar</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {services.map((srv) => {
                const isSelected = srv.id === selectedServiceId;
                return (
                  <button
                    key={srv.id}
                    type="button"
                    onClick={() => onSelectService(srv.id)}
                    className={`group flex flex-col justify-between rounded-lg border p-4 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853] ${
                      isSelected
                        ? 'border-[#D4A853]/70 bg-[#141417]'
                        : 'border-white/10 bg-[#141417] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-xs text-zinc-500 tabular-nums">
                        {srv.indexLabel}
                      </span>
                      <span className="font-mono text-xs font-medium text-[#D4A853] tabular-nums">
                        {formatDuration(srv.durationMinutes)}
                      </span>
                    </div>
                    <div className="mt-4">
                      <p className="font-display text-lg font-semibold text-[#F4F3EF] group-hover:text-[#D4A853] transition-colors">
                        {srv.name}
                      </p>
                      <p className="mt-1 text-xs text-zinc-400 line-clamp-2">
                        {srv.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Horarios */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-medium tracking-wider text-[#D4A853] uppercase">
                Horarios
              </h2>
              <span className="text-xs text-zinc-500">Cita previa</span>
            </div>

            <div className="divide-y divide-white/10 overflow-hidden rounded-lg border border-white/10 bg-[#141417]">
              {compactHours.map((row) => (
                <div
                  key={row.label}
                  className={`flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                    row.isToday ? 'bg-[#D4A853]/[0.06]' : ''
                  }`}
                >
                  <span
                    className={`text-xs font-medium ${
                      row.closed ? 'text-zinc-500' : 'text-[#F4F3EF]'
                    }`}
                  >
                    {row.label}
                    {row.isToday ? ' · Hoy' : ''}
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      row.closed ? 'text-zinc-500' : 'text-zinc-300'
                    }`}
                  >
                    {row.hours}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
