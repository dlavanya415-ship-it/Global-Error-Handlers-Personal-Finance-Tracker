package com.personalfinance.tracker.model;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;

public record CreateRecordRequest(
        @NotNull(message = "date is required")
        LocalDate date,

        @NotNull(message = "type is required (INCOME or EXPENSE)")
        TransactionType type,

        @NotBlank(message = "category is required")
        @Size(max = 40, message = "category must be at most 40 characters")
        String category,

        @NotBlank(message = "merchant is required")
        @Size(max = 64, message = "merchant must be at most 64 characters")
        String merchant,

        @NotNull(message = "amount is required")
        @DecimalMin(value = "0.00", inclusive = true, message = "amount must be non-negative")
        @DecimalMax(value = "10000000.00", inclusive = true, message = "amount exceeds maximum allowed value")
        @Digits(integer = 8, fraction = 2, message = "amount supports up to 2 decimal places")
        BigDecimal amount,

        @Size(max = 120, message = "note must be at most 120 characters")
        String note
) {
}
