export function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || 'A';
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
