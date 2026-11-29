import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  api,
  type Category,
  type CategoryTotal,
  type Expense,
  type ExpenseFilters,
  type ExpenseInput,
  type ExpensePage,
  type MonthTotal,
  type Summary,
} from './api';

export const PAGE_SIZE = 20;

export const useCategories = () =>
  useQuery({
    queryKey: ['categories'],
    queryFn: async () => (await api.get<{ categories: Category[] }>('/categories')).data.categories,
  });

export function useExpenses(filters: ExpenseFilters) {
  return useInfiniteQuery({
    queryKey: ['expenses', filters],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      (await api.get<ExpensePage>('/expenses', { params: { ...filters, limit: PAGE_SIZE, cursor: pageParam } })).data,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export const useRecentExpenses = () =>
  useQuery({
    queryKey: ['expenses', 'recent'],
    queryFn: async () => (await api.get<ExpensePage>('/expenses', { params: { limit: 5 } })).data.items,
  });

export const useSummary = (from?: string) =>
  useQuery({
    queryKey: ['analytics', 'summary', from],
    queryFn: async () => (await api.get<Summary>('/analytics/summary', { params: { from } })).data,
  });

export const useByCategory = (from?: string) =>
  useQuery({
    queryKey: ['analytics', 'by-category', from],
    queryFn: async () =>
      (await api.get<{ categories: CategoryTotal[] }>('/analytics/by-category', { params: { from } })).data.categories,
  });

export const useMonthly = (months = 6) =>
  useQuery({
    queryKey: ['analytics', 'monthly', months],
    queryFn: async () => (await api.get<{ months: MonthTotal[] }>('/analytics/monthly', { params: { months } })).data.months,
  });

// Any expense change invalidates lists AND analytics, since totals derive from the same rows.
function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['expenses'] }), qc.invalidateQueries({ queryKey: ['analytics'] })]);
}

export function useSaveExpense(id?: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: ExpenseInput) =>
      id
        ? (await api.patch<{ expense: Expense }>(`/expenses/${id}`, input)).data.expense
        : (await api.post<{ expense: Expense }>('/expenses', input)).data.expense,
    onSuccess: invalidate,
  });
}

export function useDeleteExpense() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: async (id: string) => void (await api.delete(`/expenses/${id}`)), onSuccess: invalidate });
}

export function useCategoryMutations() {
  const qc = useQueryClient();
  const invalidate = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['categories'] }),
      qc.invalidateQueries({ queryKey: ['expenses'] }),
      qc.invalidateQueries({ queryKey: ['analytics'] }),
    ]);
  return {
    create: useMutation({
      mutationFn: async (name: string) => (await api.post<{ category: Category }>('/categories', { name })).data.category,
      onSuccess: invalidate,
    }),
    rename: useMutation({
      mutationFn: async (v: { id: string; name: string }) => (await api.patch(`/categories/${v.id}`, { name: v.name })).data,
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => void (await api.delete(`/categories/${id}`)),
      onSuccess: invalidate,
    }),
    createSub: useMutation({
      mutationFn: async (v: { categoryId: string; name: string }) =>
        (await api.post(`/categories/${v.categoryId}/subcategories`, { name: v.name })).data,
      onSuccess: invalidate,
    }),
    renameSub: useMutation({
      mutationFn: async (v: { categoryId: string; id: string; name: string }) =>
        (await api.patch(`/categories/${v.categoryId}/subcategories/${v.id}`, { name: v.name })).data,
      onSuccess: invalidate,
    }),
    removeSub: useMutation({
      mutationFn: async (v: { categoryId: string; id: string }) =>
        void (await api.delete(`/categories/${v.categoryId}/subcategories/${v.id}`)),
      onSuccess: invalidate,
    }),
  };
}
