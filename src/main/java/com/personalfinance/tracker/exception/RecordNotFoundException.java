package com.personalfinance.tracker.exception;

public class RecordNotFoundException extends RuntimeException {

    private final ErrorCode errorCode = ErrorCode.RECORD_NOT_FOUND;
    private final long recordId;

    public RecordNotFoundException(long recordId) {
        super("Ledger record with id " + recordId + " was not found.");
        this.recordId = recordId;
    }

    public ErrorCode getErrorCode() {
        return errorCode;
    }

    public long getRecordId() {
        return recordId;
    }
}
