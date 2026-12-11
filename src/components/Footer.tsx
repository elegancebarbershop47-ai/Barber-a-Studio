import { STUDIO_INFO } from '../data/studioConfig';

export default function Footer() {
  return (
    <footer className="bg-[#0B0B0D] py-8 text-xs text-zinc-500">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 sm:flex-row sm:items-center sm:justify-between">
        <span className="font-display text-sm font-semibold text-[#F4F3EF]">
          {STUDIO_INFO.name}
        </span>

        <p>© {new Date().getFullYear()} {STUDIO_INFO.name}</p>
      </div>
    </footer>
  );
}
