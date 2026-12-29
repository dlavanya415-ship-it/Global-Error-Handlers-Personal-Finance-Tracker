package com.personalfinance.tracker.exception;

public class DatasetLimitExceededException extends RuntimeException {

    private final ErrorCode errorCode = ErrorCode.DATASET_LIMIT_EXCEEDED;
    private final int requested;
    private final int maxAllowed;

    public DatasetLimitExceededException(int requested, int maxAllowed) {
        super("Requested dataset size " + requested + " exceeds the configured cap of " + maxAllowed + ".");
        this.requested = requested;
        this.maxAllowed = maxAllowed;
    }

    public ErrorCode getErrorCode() {
        return errorCode;
    }

    public int getRequested() {
        return requested;
    }

    public int getMaxAllowed() {
        return maxAllowed;
    }
}
