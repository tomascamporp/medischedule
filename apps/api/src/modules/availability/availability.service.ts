// Motor de disponibilidad: genera franjas libres/ocupadas
import { DateTime } from 'luxon';

export interface Slot { start: string; end: string; available: boolean; }

export class AvailabilityService {
  constructor(private db: Db) {}

  async getSlots(doctorId: string, from: Date, to: Date, tz: string): Promise<Record<string, Slot[]>> {
    const doctor = await this.db.doctor.findUniqueOrThrow({ where: { id: doctorId } });
    const schedules = await this.db.schedule.findMany({ where: { doctorId } });
    const exceptions = await this.db.exception.findMany({
      where: { doctorId, date: { gte: from, lte: to } },
    });
    const appointments = await this.db.appointment.findMany({
      where: {
        doctorId,
        status: { in: ['pending', 'confirmed'] },
        startDatetime: { gte: from, lte: to },
      },
    });

    const busy = new Set(appointments.map(a => a.startDatetime.toISOString()));
    const now = DateTime.now().setZone(tz).plus({ hours: 2 }); // margen mínimo 2h
    const result: Record<string, Slot[]> = {};

    for (let d = DateTime.fromJSDate(from, { zone: tz });
         d <= DateTime.fromJSDate(to, { zone: tz });
         d = d.plus({ days: 1 })) {
      const dow = d.weekday % 7; // luxon: 1=lun..7=dom → 0=dom..6=sáb
      const daySchedules = schedules.filter(s => s.day_of_week === dow);
      const dayExceptions = exceptions.filter(e => e.date.toISOString().startsWith(d.toISODate()!));
      if (daySchedules.length === 0) continue;

      const slots: Slot[] = [];
      for (const s of daySchedules) {
        const start = d.set(parseTime(s.start_time));
        const end = d.set(parseTime(s.end_time));
        const breakStart = s.break_start ? d.set(parseTime(s.break_start)) : null;
        const breakEnd = s.break_end ? d.set(parseTime(s.break_end)) : null;

        for (let t = start; t < end; t = t.plus({
