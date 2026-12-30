/** 원화 포맷: 1234567 → "₩1,234,567", -5000 → "-₩5,000" */
export function formatWon(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? "-" : "";
  return `${sign}₩${Math.abs(rounded).toLocaleString("en-US")}`;
}

/** 부호 포함 원화 포맷: +₩75,000 / -₩12,000 */
export function formatSignedWon(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+₩${rounded.toLocaleString("en-US")}`;
  if (rounded < 0) return `-₩${Math.abs(rounded).toLocaleString("en-US")}`;
  return "₩0";
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatPercent(value: number, digits = 0): string {
  return `${(value * 100).toFixed(digits)}%`;
}

/** 게임 분 → "1시간 12분" / "12분" */
export function formatDurationMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h < 24) return rest === 0 ? `${h}시간` : `${h}시간 ${rest}분`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh === 0 ? `${d}일` : `${d}일 ${rh}시간`;
}
