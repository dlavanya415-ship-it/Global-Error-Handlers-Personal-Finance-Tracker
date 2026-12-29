package com.personalfinance.tracker.model;

import java.math.BigDecimal;
import java.time.LocalDate;

public record LedgerRecord(
        long id,
        LocalDate date,
        TransactionType type,
        String category,
        String merchant,
        BigDecimal amount,
        String note
) {
}
