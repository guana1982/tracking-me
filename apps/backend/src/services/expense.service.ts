import { prisma } from '../lib/prisma.js';
import type { ExpenseDTO, ExpenseWithPeriodDTO, CreateExpenseDTO, UpdateExpenseDTO, ExpenseFilters, PaginatedResponse } from '@budget/shared';
import { AppError } from '../lib/error-handler.js';
import type { Category } from '@budget/shared';
import { monthPeriodService } from './month-period.service.js';
import { spendingCategoryService } from './spending-category.service.js';
import { amountForTricountTransition } from './expense-amount.js';

export class ExpenseService {
  /**
   * Get expenses for a period with filters and pagination (user-scoped)
   */
  async getByPeriodKey(
    periodKey: string,
    userId: string,
    filters: ExpenseFilters = {}
  ): Promise<PaginatedResponse<ExpenseDTO>> {
    const period = await prisma.monthPeriod.findFirst({
      where: { periodKey, userId },
    });

    if (!period) {
      throw new AppError(`Month period ${periodKey} not found`, 404, 'NOT_FOUND');
    }

    const { category, startDate, endDate, search, page = 1, pageSize = 20 } = filters;

    // Build where clause
    const where: any = {
      monthPeriodId: period.id,
    };

    if (category) {
      where.category = category;
    }

    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate);
      if (endDate) where.date.lte = new Date(endDate);
    }

    if (search) {
      where.OR = [
        { label: { contains: search, mode: 'insensitive' } },
        { notes: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Get total count
    const total = await prisma.expense.count({ where });

    // Get paginated results
    const expenses = await prisma.expense.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return {
      items: expenses.map(this.toDTO),
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * Get all expenses for a period (no pagination, for calculations) (user-scoped)
   */
  async getAllByPeriodKey(periodKey: string, userId: string): Promise<ExpenseDTO[]> {
    const period = await prisma.monthPeriod.findFirst({
      where: { periodKey, userId },
      include: {
        expenses: {
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        },
      },
    });

    if (!period) {
      throw new AppError(`Month period ${periodKey} not found`, 404, 'NOT_FOUND');
    }

    return period.expenses.map(this.toDTO);
  }

  /**
   * Get all expenses for a user across all periods (no pagination, for exports)
   */
  async getAllByUser(userId: string): Promise<ExpenseWithPeriodDTO[]> {
    const expenses = await prisma.expense.findMany({
      where: { monthPeriod: { userId } },
      include: {
        monthPeriod: { select: { periodKey: true } },
      },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    });

    return expenses.map((expense) => ({
      ...this.toDTO(expense),
      periodKey: expense.monthPeriod.periodKey,
    }));
  }

  /**
   * Get recent expenses for a period (user-scoped)
   */
  async getRecent(periodKey: string, userId: string, limit: number = 5): Promise<ExpenseDTO[]> {
    const period = await prisma.monthPeriod.findFirst({
      where: { periodKey, userId },
    });

    if (!period) {
      throw new AppError(`Month period ${periodKey} not found`, 404, 'NOT_FOUND');
    }

    const expenses = await prisma.expense.findMany({
      where: { monthPeriodId: period.id },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });

    return expenses.map(this.toDTO);
  }

  /**
   * Get expense by ID (user-scoped)
   */
  async getById(id: string, userId: string): Promise<ExpenseDTO | null> {
    const expense = await prisma.expense.findFirst({
      where: {
        id,
        monthPeriod: { userId },
      },
    });

    return expense ? this.toDTO(expense) : null;
  }

  /**
   * Create a new expense (user-scoped)
   * Auto-creates the month period if it doesn't exist
   */
  async create(periodKey: string, userId: string, data: CreateExpenseDTO): Promise<ExpenseDTO> {
    // Parse periodKey to get year and month
    const [yearStr, monthStr] = periodKey.split('-');
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);

    if (isNaN(year) || isNaN(month) || month < 1 || month > 12) {
      throw new AppError(`Invalid period key format: ${periodKey}`, 400, 'INVALID_PERIOD_KEY');
    }

    // Get or create period (handles race conditions)
    const monthPeriod = await monthPeriodService.getOrCreate(userId, year, month);

    // Parse date properly to avoid timezone issues
    let parsedDate: Date;
    if (data.date.length === 10) {
      // If it's just a date (YYYY-MM-DD), parse it as local date at noon to avoid timezone shifts
      const [year, month, day] = data.date.split('-').map(Number);
      parsedDate = new Date(year, month - 1, day, 12, 0, 0);
    } else {
      parsedDate = new Date(data.date);
    }

    // Calculate final amount and label for tricount expenses
    const finalAmount = data.tricountType ? data.amount / 2 : data.amount;
    const tricountPrefix = data.tricountType
      ? `Tricount ${data.tricountType === 'IO' ? 'Io' : 'Fra'}: `
      : '';
    const finalLabel = tricountPrefix + data.label;

    // Auto-classify from the label (SAVINGS rows are transfers, not spending)
    const spendingCategoryId =
      data.category === 'SAVINGS'
        ? null
        : await spendingCategoryService.classifyForUser(userId, finalLabel);

    const expense = await prisma.expense.create({
      data: {
        monthPeriodId: monthPeriod.id,
        date: parsedDate,
        category: data.category,
        label: finalLabel,
        amount: finalAmount,
        notes: data.notes || null,
        isFixed: data.isFixed ?? false,
        tricountType: data.tricountType ?? null,
        spendingCategoryId,
        importSource: data.importSource ?? null,
      },
    });

    return this.toDTO(expense);
  }

  /**
   * Update an expense (user-scoped)
   */
  async update(id: string, userId: string, data: UpdateExpenseDTO): Promise<ExpenseDTO> {
    const existing = await prisma.expense.findFirst({
      where: {
        id,
        monthPeriod: { userId },
      },
    });

    if (!existing) {
      throw new AppError('Expense not found', 404, 'NOT_FOUND');
    }

    // A Tricount copy already holds only this user's share: re-flagging it would halve or double it
    if (
      existing.tricountEntryId &&
      data.tricountType !== undefined &&
      data.tricountType !== existing.tricountType
    ) {
      throw new AppError(
        'Questa spesa arriva dalla pagina Tricount: modificala da lì',
        400,
        'TRICOUNT_MANAGED'
      );
    }

    // Parse date properly to avoid timezone issues
    let parsedDate: Date | undefined;
    if (data.date) {
      // If it's just a date (YYYY-MM-DD), parse it as local date at noon to avoid timezone shifts
      if (data.date.length === 10) {
        const [year, month, day] = data.date.split('-').map(Number);
        parsedDate = new Date(year, month - 1, day, 12, 0, 0);
      } else {
        parsedDate = new Date(data.date);
      }
    }

    // Spending category: explicit override wins; otherwise re-classify when the
    // label or budget category changes (manual overrides are never touched)
    let spendingCategoryId: string | null | undefined;
    let spendingCategoryManual: boolean | undefined;
    const finalCategory = data.category ?? existing.category;
    const finalLabel = data.label ?? existing.label;

    if (data.spendingCategoryId !== undefined) {
      if (data.spendingCategoryId === null) {
        // Back to auto classification
        spendingCategoryId =
          finalCategory === 'SAVINGS'
            ? null
            : await spendingCategoryService.classifyForUser(userId, finalLabel);
        spendingCategoryManual = false;
      } else {
        const category = await prisma.spendingCategory.findFirst({
          where: { id: data.spendingCategoryId, userId },
        });
        if (!category) {
          throw new AppError('Spending category not found', 404, 'NOT_FOUND');
        }
        spendingCategoryId = data.spendingCategoryId;
        spendingCategoryManual = true;
      }
    } else if (
      !existing.spendingCategoryManual &&
      (data.label !== undefined || data.category !== undefined)
    ) {
      spendingCategoryId =
        finalCategory === 'SAVINGS'
          ? null
          : await spendingCategoryService.classifyForUser(userId, finalLabel);
    }

    const updatedAmount = data.tricountType !== undefined
      ? amountForTricountTransition(
          data.amount ?? existing.amount,
          existing.tricountType as 'IO' | 'FRA' | null,
          data.tricountType
        )
      : data.amount;

    const expense = await prisma.expense.update({
      where: { id },
      data: {
        date: parsedDate,
        category: data.category ?? undefined,
        label: data.label ?? undefined,
        amount: updatedAmount ?? undefined,
        notes: data.notes !== undefined ? data.notes : undefined,
        isFixed: data.isFixed ?? undefined,
        tricountType: data.tricountType !== undefined ? data.tricountType : undefined,
        spendingCategoryId,
        spendingCategoryManual,
      },
    });

    return this.toDTO(expense);
  }

  /**
   * Delete an expense (user-scoped)
   */
  async delete(id: string, userId: string): Promise<void> {
    const existing = await prisma.expense.findFirst({
      where: {
        id,
        monthPeriod: { userId },
      },
    });

    if (!existing) {
      throw new AppError('Expense not found', 404, 'NOT_FOUND');
    }

    await prisma.expense.delete({
      where: { id },
    });
  }

  /**
   * Get totals by category for a period (user-scoped)
   */
  async getTotalsByCategory(periodKey: string, userId: string): Promise<Record<Category, number>> {
    const period = await prisma.monthPeriod.findFirst({
      where: { periodKey, userId },
    });

    if (!period) {
      throw new AppError(`Month period ${periodKey} not found`, 404, 'NOT_FOUND');
    }

    const totals = await prisma.expense.groupBy({
      by: ['category'],
      where: { monthPeriodId: period.id },
      _sum: { amount: true },
    });

    return {
      NEEDS: totals.find((t: { category: string }) => t.category === 'NEEDS')?._sum.amount ?? 0,
      WANTS: totals.find((t: { category: string }) => t.category === 'WANTS')?._sum.amount ?? 0,
      SAVINGS: totals.find((t: { category: string }) => t.category === 'SAVINGS')?._sum.amount ?? 0,
      EXTRA: totals.find((t: { category: string }) => t.category === 'EXTRA')?._sum.amount ?? 0,
    };
  }

  private toDTO(expense: {
    id: string;
    monthPeriodId: string;
    date: Date;
    category: string;
    label: string;
    amount: number;
    notes: string | null;
    isFixed: boolean;
    tricountType: string | null;
    spendingCategoryId: string | null;
    spendingCategoryManual: boolean;
    importSource: string | null;
    tricountEntryId: string | null;
    createdAt: Date;
  }): ExpenseDTO {
    return {
      id: expense.id,
      monthPeriodId: expense.monthPeriodId,
      date: expense.date.toISOString(),
      category: expense.category as Category,
      label: expense.label,
      amount: expense.amount,
      notes: expense.notes,
      isFixed: expense.isFixed,
      tricountType: expense.tricountType as 'IO' | 'FRA' | null,
      spendingCategoryId: expense.spendingCategoryId,
      spendingCategoryManual: expense.spendingCategoryManual,
      importSource: expense.importSource === 'BANK_FILE' ? 'BANK_FILE' : null,
      tricountEntryId: expense.tricountEntryId,
      createdAt: expense.createdAt.toISOString(),
    };
  }
}

export const expenseService = new ExpenseService();
