/** All prices displayed as 2 dp, ie ticks x 0.01. */
export function formatPrice(ticks: number | null | undefined): string {
  return ticks == null ? '–' : (ticks / 100).toFixed(2);
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString([], { hour12: false });
}
