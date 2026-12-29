package com.personalfinance.tracker.exception;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
    INVALID_FILTER(HttpStatus.BAD_REQUEST, "Invalid filter parameter supplied."),
    VALIDATION_FAILED(HttpStatus.BAD_REQUEST, "Request validation failed."),
    MALFORMED_REQUEST(HttpStatus.BAD_REQUEST, "Request body could not be parsed."),
    TYPE_MISMATCH(HttpStatus.BAD_REQUEST, "One or more parameters have an invalid type."),
    RECORD_NOT_FOUND(HttpStatus.NOT_FOUND, "The requested ledger record was not found."),
    ENDPOINT_NOT_FOUND(HttpStatus.NOT_FOUND, "The requested endpoint does not exist."),
    METHOD_NOT_ALLOWED(HttpStatus.METHOD_NOT_ALLOWED, "HTTP method is not supported for this endpoint."),
    DATASET_LIMIT_EXCEEDED(HttpStatus.PAYLOAD_TOO_LARGE, "Requested dataset size exceeds configured maximum cap."),
    INTERNAL_ERROR(HttpStatus.INTERNAL_SERVER_ERROR, "An unexpected error occurred. Reference the traceId when contacting support.");

    private final HttpStatus status;
    private final String defaultMessage;

    ErrorCode(HttpStatus status, String defaultMessage) {
        this.status = status;
        this.defaultMessage = defaultMessage;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getDefaultMessage() {
        return defaultMessage;
    }
}
