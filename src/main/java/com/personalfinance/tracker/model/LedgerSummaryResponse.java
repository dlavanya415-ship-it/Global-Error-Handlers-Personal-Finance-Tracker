package com.personalfinance.tracker.model;

import java.math.BigDecimal;
import java.util.List;

public record LedgerSummaryResponse(
        int datasetSize,
        int matchedCount,
        BigDecimal totalIncome,
        BigDecimal totalExpense,
        BigDecimal netBalance,
        double seedMs,
        double queryMs,
        long seedBudgetMs,
        long queryBudgetMs,
        boolean seedWithinBudget,
        boolean queryWithinBudget,
        String appliedQuery,
        List<LedgerRecord> sampleRecords,
        String traceId
) {
}
