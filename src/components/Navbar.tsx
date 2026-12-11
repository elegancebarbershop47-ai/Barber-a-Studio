import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { STUDIO_INFO } from '../data/studioConfig';

export type HubTab = 'reservar' | 'cliente' | 'barbero';

interface NavbarProps {
  onNavigateTab: (tab: HubTab) => void;
}

export default function Navbar({ onNavigateTab }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleTabLink = (tab: HubTab) => {
    setMobileOpen(false);
    onNavigateTab(tab);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0B0D]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        {/* Zona 1: Wordmark */}
        <a
          href="#inicio"
          className="font-display text-xl font-semibold tracking-tight text-[#F4F3EF] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]"
        >
          {STUDIO_INFO.name}
        </a>

        {/* Zona 2: Enlaces de navegación */}
        <nav
          aria-label="Navegación principal"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400"
        >
          <a
            href="#inicio"
            className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#F4F3EF] hover:underline hover:underline-offset-4"
          >
            Estudio
          </a>
          <a
            href="#servicios-horarios"
            className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#F4F3EF] hover:underline hover:underline-offset-4"
          >
            Servicios y Horarios
          </a>
          <button
            type="button"
            onClick={() => handleTabLink('cliente')}
            className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#F4F3EF] hover:underline hover:underline-offset-4"
          >
            Mi Cita
          </button>
          <button
            type="button"
            onClick={() => handleTabLink('barbero')}
            className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#F4F3EF] hover:underline hover:underline-offset-4"
          >
            Agenda
          </button>
        </nav>

        {/* Zona 3: Acción principal */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleTabLink('reservar')}
            className="hidden sm:inline-flex items-center justify-center rounded-md bg-[#D4A853] px-4 py-2 text-xs font-semibold text-[#0B0B0D] transition-colors duration-150 hover:bg-[#E0B96B] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4A853]"
          >
            Reserva tu cita
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Cerrar menú' : 'Abrir menú'}
            className="inline-flex md:hidden items-center justify-center rounded-md border border-white/15 p-2 text-zinc-200 transition-colors hover:bg-white/5"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#0B0B0D] px-6 py-4 md:hidden">
          <nav className="flex flex-col gap-3 text-sm font-medium text-zinc-300">
            <a
              href="#inicio"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 hover:text-[#F4F3EF]"
            >
              Estudio
            </a>
            <a
              href="#servicios-horarios"
              onClick={() => setMobileOpen(false)}
              className="py-1.5 hover:text-[#F4F3EF]"
            >
              Servicios y Horarios
            </a>
            <button
              type="button"
              onClick={() => handleTabLink('cliente')}
              className="py-1.5 text-left hover:text-[#F4F3EF]"
            >
              Mi Cita
            </button>
            <button
              type="button"
              onClick={() => handleTabLink('barbero')}
              className="py-1.5 text-left hover:text-[#F4F3EF]"
            >
              Agenda
            </button>
            <button
              type="button"
              onClick={() => handleTabLink('reservar')}
              className="mt-2 w-full rounded-md bg-[#D4A853] px-4 py-2.5 text-center text-sm font-semibold text-[#0B0B0D]"
            >
              Reserva tu cita
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
