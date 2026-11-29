import axios, { isAxiosError } from 'axios';

// Same-origin in dev (Vite proxy) and prod (reverse proxy), so the httpOnly cookie is sent automatically.
export const api = axios.create({ baseURL: '/api', withCredentials: true });

export function errorMessage(e: unknown): string {
  if (isAxiosError(e)) {
    const err = e.response?.data?.error;
    if (Array.isArray(err?.details) && err.details.length) {
      return err.details.map((d: { message: string }) => d.message).join('. ');
    }
    if (err?.message) return err.message;
    if (!e.response) return 'Cannot reach the server. Is the API running?';
  }
  return 'Something went wrong. Please try again.';
}

export type User = { id: string; email: string; createdAt: string };
export type Subcategory = { id: string; name: string };
export type Category = { id: string; name: string; color: string; subcategories: Subcategory[] };
export type Expense = {
  id: string;
  amountCents: number;
  currency: string;
  date: string;
  note: string | null;
  category: Omit<Category, 'subcategories'>;
  subcategory: Subcategory | null;
};
export type ExpensePage = { items: Expense[]; nextCursor: string | null };
export type Summary = { currency: string; totalCents: number; count: number; averageCents: number };
export type CategoryTotal = { categoryId: string; name: string; color: string; totalCents: number; count: number; share: number };
export type MonthTotal = { month: string; totalCents: number; count: number };
export type ExpenseInput = { amountCents: number; categoryId: string; subcategoryId?: string | null; date: string; note?: string };
export type ExpenseFilters = { categoryId?: string; from?: string; to?: string };
