// Accent palette inspired by the reference design (red, blue, violet, cyan, plus amber/emerald).
// Category colours are assigned by the server (see PALETTE in server categories.service.ts); keep these in sync.
export const ACCENTS = ['#f43f5e', '#3b82f6', '#8b5cf6', '#06b6d4', '#f59e0b', '#10b981'] as const;

export const ACCENT = { rose: ACCENTS[0], blue: ACCENTS[1], violet: ACCENTS[2], cyan: ACCENTS[3] } as const;
