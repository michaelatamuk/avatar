export function initials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || 'A';
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function speechLanguage(text: string, personaLanguage: string): string {
  const explicit = personaLanguage.trim().toLowerCase();
  if (explicit && explicit !== 'auto') {
    return explicit.split(/[-_]/)[0] || 'en';
  }
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh';
  if (/[\u0400-\u04ff]/.test(text)) return 'ru';
  return 'en';
}
