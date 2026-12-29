package com.personalfinance.tracker.exception;

import java.util.Map;

public class InvalidFilterException extends RuntimeException {

    private final ErrorCode errorCode = ErrorCode.INVALID_FILTER;
    private final Map<String, String> details;

    public InvalidFilterException(String message) {
        this(message, Map.of());
    }

    public InvalidFilterException(String message, Map<String, String> details) {
        super(message);
        this.details = details == null ? Map.of() : Map.copyOf(details);
    }

    public ErrorCode getErrorCode() {
        return errorCode;
    }

    public Map<String, String> getDetails() {
        return details;
    }
}
