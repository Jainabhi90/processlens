import type { StatusTone } from '@/components/workspace/StatusLabel';

export function formatExecutiveMinutes(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min)) {
    return 'Unknown';
  }
  const rounded = Math.round(min * 10) / 10;
  if (rounded >= 1440) {
    const days = Math.round((rounded / 1440) * 10) / 10;
    return `${rounded.toLocaleString()} min (${days} d)`;
  }
  if (rounded >= 60) {
    const hours = Math.round((rounded / 60) * 10) / 10;
    return `${rounded.toLocaleString()} min (${hours} h)`;
  }
  return `${rounded} min`;
}

export function formatExecutivePercent(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return 'Unknown';
  }
  return `${Math.round(val * 10) / 10}%`;
}

export function formatExecutiveCount(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) {
    return 'Unknown';
  }
  return Math.round(val).toLocaleString();
}

export function getHealthTone(score: number): StatusTone {
  if (score >= 70) return 'success';
  if (score >= 50) return 'warning';
  return 'danger';
}

export function getSeverityTone(severity: 'critical' | 'warning' | 'info'): StatusTone {
  if (severity === 'critical') return 'danger';
  if (severity === 'warning') return 'warning';
  return 'info';
}
