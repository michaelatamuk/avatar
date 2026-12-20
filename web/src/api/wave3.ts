import { request } from './http';

export interface Wave3Capability {
  id: string;
  title: string;
  description: string;
  local_only: boolean;
  worker_required: boolean;
  available: boolean;
  label: string;
  note: string;
  missing_worker_note: string;
  optional_engine?: string;
  endpoints?: string[];
  styles?: string[];
  palettes?: string[];
  presets?: string[];
}

export interface Wave3MissingWorkerPattern {
  available: false;
  badge: string;
  note: string;
}

export interface Wave3Info {
  batch: string;
  capabilities: Wave3Capability[];
  label: string;
  local_only: boolean;
  worker_required: boolean;
  note: string;
  missing_worker_pattern: Wave3MissingWorkerPattern;
}

export interface Wave3CapabilityState {
  available: boolean;
  badge: string;
  note: string;
}

export function wave3Info(): Promise<Wave3Info> {
  return request<Wave3Info>('/api/wave3/info');
}

/**
 * Honest capability state for Wave 3 UI: an unavailable ability shows what local setup is
 * needed from the backend's missing_worker_note instead of faking output.
 */
export function wave3CapabilityState(capability: Wave3Capability): Wave3CapabilityState {
  if (capability.available) {
    return { available: true, badge: capability.label, note: capability.note };
  }
  return {
    available: false,
    badge: 'Needs local setup',
    note: capability.missing_worker_note || capability.note,
  };
}
