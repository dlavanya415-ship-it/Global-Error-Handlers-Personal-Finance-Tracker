package com.personalfinance.tracker.config;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/**
 * Strongly typed configuration bound from config/application.properties.
 * Fail-fast validation prevents booting with unsafe dataset caps or budgets.
 */
@Validated
@ConfigurationProperties(prefix = "app")
public record AppProperties(
        @Valid @NotNull Dataset dataset,
        @Valid @NotNull Query query,
        @Valid @NotNull Budgets budgets
) {

    public record Dataset(
            @Min(1) @Max(500_000) int defaultSize,
            @Min(1) @Max(500_000) int maxSize,
            long seedValue
    ) {
    }

    public record Query(
            @Min(4) @Max(256) int maxLength,
            @Min(1) @Max(100) int defaultPageSize,
            @Min(1) @Max(200) int maxPageSize
    ) {
    }

    public record Budgets(
            @Min(1) long seedMs,
            @Min(1) long queryMs
    ) {
    }
}
