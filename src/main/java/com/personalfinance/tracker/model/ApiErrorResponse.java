package com.personalfinance.tracker.model;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.Map;

/**
 * Consistent JSON contract emitted for all 4xx and 5xx responses.
 * Explicitly excludes stack traces, exception class names, and internal causes.
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ApiErrorResponse(
        Instant timestamp,
        int status,
        String error,
        String code,
        String message,
        String path,
        String traceId,
        Map<String, String> details
) {
}
