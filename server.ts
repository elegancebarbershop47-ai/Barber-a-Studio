import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_SERVICES,
  STUDIO_INFO,
  WEEKLY_SCHEDULE,
} from './src/data/studioConfig.ts';
import type {
  Appointment,
  AppointmentStatus,
  BlockedSlot,
  ServiceId,
  ServiceItem,
} from './src/types/booking.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'studio-db.json');
const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24 horas

interface StudioDatabase {
  appointments: Appointment[];
  blockedSlots: BlockedSlot[];
  serviceDurations: Partial<Record<ServiceId, number>>;
  studioWhatsApp: string;
  adminPinHash: string;
}

function hashPin(pin: string, salt?: string): string {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, usedSalt, 32).toString('hex');
  return `${usedSalt}:${derived}`;
}

function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(pin, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function createInitialDb(): StudioDatabase {
  const defaultPin = process.env.BARBER_PIN || '1234';
  return {
    appointments: [],
    blockedSlots: [],
    serviceDurations: {},
    studioWhatsApp: '',
    adminPinHash: hashPin(defaultPin),
  };
}

function ensureDbLoaded(): StudioDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StudioDatabase>;
    const fallback = createInitialDb();
    return {
      appointments: Array.isArray(parsed.appointments) ? parsed.appointments : [],
      blockedSlots: Array.isArray(parsed.blockedSlots) ? parsed.blockedSlots : [],
      serviceDurations:
        parsed.serviceDurations && typeof parsed.serviceDurations === 'object'
          ? parsed.serviceDurations
          : {},
      studioWhatsApp:
        typeof parsed.studioWhatsApp === 'string' ? parsed.studioWhatsApp : '',
      adminPinHash:
        typeof parsed.adminPinHash === 'string' && parsed.adminPinHash.includes(':')
          ? parsed.adminPinHash
          : fallback.adminPinHash,
    };
  } catch {
    return createInitialDb();
  }
}

let dbState: StudioDatabase = ensureDbLoaded();
let writeChain: Promise<void> = Promise.resolve();

function persistDb(snapshot: StudioDatabase): Promise<void> {
  writeChain = writeChain.then(async () => {
    if (!fs.existsSync(DATA_DIR)) {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp`;
    await fs.promises.writeFile(tmpFile, JSON.stringify(snapshot, null, 2), 'utf8');
    await fs.promises.rename(tmpFile, DB_FILE);
  });
  return writeChain;
}

const adminSessions = new Map<string, number>();

function cleanExpiredSessions(): void {
  const now = Date.now();
  for (const [token, expiresAt] of adminSessions.entries()) {
    if (expiresAt <= now) {
      adminSessions.delete(token);
    }
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  cleanExpiredSessions();
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Sesión privada requerida.' });
    return;
  }
  const expiresAt = adminSessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    adminSessions.delete(token);
    res.status(401).json({ error: 'Tu sesión expiró. Ingresa tu PIN nuevamente.' });
    return;
  }
  next();
}

function getEffectiveServices(db: StudioDatabase): ServiceItem[] {
  return DEFAULT_SERVICES.map((srv) => {
    const customDuration = db.serviceDurations[srv.id];
    return {
      ...srv,
      durationMinutes:
        typeof customDuration === 'number' && customDuration >= 15
          ? customDuration
          : srv.durationMinutes,
    };
  });
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toDateStr(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseDateStr(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

function generateUniqueCode(existing: Appointment[]): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const existingCodes = new Set(existing.map((a) => a.code));
  for (let attempt = 0; attempt < 20; attempt++) {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const candidate = `ELG-${suffix}`;
    if (!existingCodes.has(candidate)) return candidate;
  }
  return `ELG-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Datos públicos para clientes (no expone datos personales de otros clientes)
  app.get('/api/studio', (_req, res) => {
    const services = getEffectiveServices(dbState);
    const busySlots = dbState.appointments
      .filter((a) => a.status !== 'cancelada')
      .map((a) => ({
        dateStr: a.dateStr,
        startMinutes: a.startMinutes,
        endMinutes: a.endMinutes,
      }));

    res.json({
      services,
      blockedSlots: dbState.blockedSlots,
      busySlots,
      studioWhatsApp: dbState.studioWhatsApp,
      studioName: STUDIO_INFO.name,
    });
  });

  // Crear cita (sin registro de cliente)
  app.post('/api/appointments', async (req, res) => {
    const body = req.body as {
      serviceId?: ServiceId;
      dateStr?: string;
      startMinutes?: number;
      clientName?: string;
      clientPhone?: string;
      notes?: string;
    };

    const services = getEffectiveServices(dbState);
    const service = services.find((s) => s.id === body.serviceId);
    if (!service) {
      res.status(400).json({ error: 'Servicio no válido.' });
      return;
    }

    if (typeof body.dateStr !== 'string') {
      res.status(400).json({ error: 'Fecha inválida.' });
      return;
    }
    const parsedDate = parseDateStr(body.dateStr);
    if (!parsedDate) {
      res.status(400).json({ error: 'Formato de fecha inválido.' });
      return;
    }

    const now = new Date();
    const todayStr = toDateStr(now);
    if (body.dateStr < todayStr) {
      res.status(400).json({ error: 'No puedes reservar en una fecha pasada.' });
      return;
    }

    const schedule = WEEKLY_SCHEDULE[parsedDate.getDay()];
    if (!schedule || !schedule.isOpen) {
      res.status(400).json({ error: 'El estudio permanece cerrado ese día.' });
      return;
    }

    const startMinutes = Number(body.startMinutes);
    if (!Number.isInteger(startMinutes) || startMinutes < 0 || startMinutes >= 24 * 60) {
      res.status(400).json({ error: 'Horario inválido.' });
      return;
    }

    const endMinutes = startMinutes + service.durationMinutes;
    const fitsBlock = schedule.blocks.some(
      (b) => startMinutes >= b.startMinutes && endMinutes <= b.endMinutes
    );
    if (!fitsBlock) {
      res.status(400).json({ error: 'El horario elegido está fuera del turno de atención.' });
      return;
    }

    if (body.dateStr === todayStr) {
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
      if (startMinutes <= currentMinutes + 15) {
        res.status(400).json({ error: 'Ese horario de hoy ya pasó.' });
        return;
      }
    }

    const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
    const clientPhone = typeof body.clientPhone === 'string' ? body.clientPhone.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : '';

    if (clientName.length < 2 || clientName.length > 100) {
      res.status(400).json({ error: 'Ingresa tu nombre completo (2 a 100 caracteres).' });
      return;
    }

    const digitsOnly = clientPhone.replace(/\D/g, '');
    if (digitsOnly.length < 8 || clientPhone.length > 30) {
      res.status(400).json({ error: 'Ingresa un WhatsApp o teléfono válido (mínimo 8 dígitos).' });
      return;
    }

    const hasBlockedOverlap = dbState.blockedSlots.some(
      (b) =>
        b.dateStr === body.dateStr &&
        startMinutes < b.endMinutes &&
        endMinutes > b.startMinutes
    );
    if (hasBlockedOverlap) {
      res.status(409).json({ error: 'Este horario fue bloqueado por el estudio.' });
      return;
    }

    const hasAppointmentOverlap = dbState.appointments.some(
      (a) =>
        a.dateStr === body.dateStr &&
        a.status !== 'cancelada' &&
        startMinutes < a.endMinutes &&
        endMinutes > a.startMinutes
    );
    if (hasAppointmentOverlap) {
      res.status(409).json({ error: 'Este horario acaba de ser ocupado. Elige otro disponible.' });
      return;
    }

    const appointment: Appointment = {
      id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      code: generateUniqueCode(dbState.appointments),
      serviceId: service.id,
      serviceName: service.name,
      durationMinutes: service.durationMinutes,
      dateStr: body.dateStr,
      startMinutes,
      endMinutes,
      clientName,
      clientPhone,
      notes: notes || undefined,
      status: 'confirmada',
      createdAt: new Date().toISOString(),
    };

    dbState.appointments.push(appointment);
    await persistDb(dbState);

    res.status(201).json({ appointment });
  });

  // Consultar cita propia por código exacto o teléfono (>= 6 dígitos)
  app.get('/api/appointments/lookup', (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ) {
      res.json({ appointments: [] });
      return;
    }

    const upperQ = rawQ.toUpperCase();
    const digitsQ = rawQ.replace(/\D/g, '');
    const isCodeSearch = /^ELG-[A-Z0-9]{4}$/.test(upperQ);

    if (!isCodeSearch && digitsQ.length < 6) {
      res.status(400).json({
        error: 'Ingresa tu código completo (ej. ELG-A4K2) o al menos 6 dígitos de tu teléfono.',
      });
      return;
    }

    const matches = dbState.appointments
      .filter((a) => {
        if (isCodeSearch) return a.code.toUpperCase() === upperQ;
        return a.clientPhone.replace(/\D/g, '').includes(digitsQ);
      })
      .sort((a, b) =>
        `${a.dateStr}-${String(a.startMinutes).padStart(4, '0')}`.localeCompare(
          `${b.dateStr}-${String(b.startMinutes).padStart(4, '0')}`
        )
      );

    res.json({ appointments: matches });
  });

  // Cancelar cita propia (requiere código de confirmación coincidente)
  app.post('/api/appointments/:id/cancel', async (req, res) => {
    const { id } = req.params;
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const appt = dbState.appointments.find((a) => a.id === id);

    if (!appt) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }
    if (appt.code.toUpperCase() !== code) {
      res.status(403).json({ error: 'Código de reserva inválido.' });
      return;
    }
    if (appt.status === 'cancelada') {
      res.json({ appointment: appt });
      return;
    }

    appt.status = 'cancelada';
    await persistDb(dbState);
    res.json({ appointment: appt });
  });

  // Login del panel privado del barbero
  app.post('/api/admin/login', (req, res) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!pin || !verifyPin(pin, dbState.adminPinHash)) {
      res.status(401).json({ error: 'PIN incorrecto.' });
      return;
    }

    cleanExpiredSessions();
    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + SESSION_TTL_MS);
    res.json({ token });
  });

  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.slice(7).trim();
    adminSessions.delete(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    res.json({
      appointments: dbState.appointments,
      blockedSlots: dbState.blockedSlots,
      services: getEffectiveServices(dbState),
      studioWhatsApp: dbState.studioWhatsApp,
    });
  });

  app.patch('/api/admin/appointments/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const status = req.body?.status as AppointmentStatus | undefined;
    if (status !== 'confirmada' && status !== 'completada' && status !== 'cancelada') {
      res.status(400).json({ error: 'Estado inválido.' });
      return;
    }

    const appt = dbState.appointments.find((a) => a.id === id);
    if (!appt) {
      res.status(404).json({ error: 'Cita no encontrada.' });
      return;
    }

    appt.status = status;
    await persistDb(dbState);
    res.json({ appointment: appt });
  });

  app.post('/api/admin/blocks', requireAdmin, async (req, res) => {
    const body = req.body as {
      dateStr?: string;
      startMinutes?: number;
      endMinutes?: number;
      reason?: string;
    };

    if (typeof body.dateStr !== 'string' || !parseDateStr(body.dateStr)) {
      res.status(400).json({ error: 'Fecha inválida.' });
      return;
    }

    const parsedDate = parseDateStr(body.dateStr)!;
    const sched = WEEKLY_SCHEDULE[parsedDate.getDay()];
    if (!sched.isOpen) {
      res.status(400).json({ error: 'Los martes el estudio ya está cerrado.' });
      return;
    }

    const startMinutes = Number(body.startMinutes);
    const endMinutes = Number(body.endMinutes);
    if (
      !Number.isInteger(startMinutes) ||
      !Number.isInteger(endMinutes) ||
      endMinutes <= startMinutes
    ) {
      res.status(400).json({ error: 'Rango de horas inválido.' });
      return;
    }

    const block: BlockedSlot = {
      id: `blk-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      dateStr: body.dateStr,
      startMinutes,
      endMinutes,
      reason:
        typeof body.reason === 'string' && body.reason.trim()
          ? body.reason.trim().slice(0, 120)
          : 'Bloqueo de agenda',
    };

    dbState.blockedSlots.push(block);
    await persistDb(dbState);
    res.status(201).json({ block });
  });

  app.delete('/api/admin/blocks/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    dbState.blockedSlots = dbState.blockedSlots.filter((b) => b.id !== id);
    await persistDb(dbState);
    res.json({ ok: true });
  });

  app.patch('/api/admin/services', requireAdmin, async (req, res) => {
    const body = req.body as {
      reset?: boolean;
      serviceId?: ServiceId;
      durationMinutes?: number;
    };

    if (body.reset) {
      dbState.serviceDurations = {};
      await persistDb(dbState);
      res.json({ services: getEffectiveServices(dbState) });
      return;
    }

    const validService = DEFAULT_SERVICES.find((s) => s.id === body.serviceId);
    const duration = Number(body.durationMinutes);
    if (!validService || !Number.isInteger(duration) || duration < 15 || duration > 240) {
      res.status(400).json({ error: 'Duración inválida.' });
      return;
    }

    dbState.serviceDurations[validService.id] = duration;
    await persistDb(dbState);
    res.json({ services: getEffectiveServices(dbState) });
  });

  app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
    const body = req.body as {
      studioWhatsApp?: string;
      currentPin?: string;
      newPin?: string;
    };

    if (typeof body.studioWhatsApp === 'string') {
      dbState.studioWhatsApp = body.studioWhatsApp.trim().slice(0, 30);
    }

    if (typeof body.newPin === 'string' && body.newPin.trim().length > 0) {
      const currentPin = typeof body.currentPin === 'string' ? body.currentPin.trim() : '';
      if (!verifyPin(currentPin, dbState.adminPinHash)) {
        res.status(401).json({ error: 'El PIN actual no coincide.' });
        return;
      }
      const nextPin = body.newPin.trim();
      if (nextPin.length < 4 || nextPin.length > 16) {
        res.status(400).json({ error: 'El nuevo PIN debe tener entre 4 y 16 caracteres.' });
        return;
      }
      dbState.adminPinHash = hashPin(nextPin);
    }

    await persistDb(dbState);
    res.json({ studioWhatsApp: dbState.studioWhatsApp, pinUpdated: Boolean(body.newPin) });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Elegance Studio listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
