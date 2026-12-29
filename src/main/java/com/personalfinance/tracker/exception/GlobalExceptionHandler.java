package com.personalfinance.tracker.exception;

import com.personalfinance.tracker.config.TraceIdFilter;
import com.personalfinance.tracker.model.ApiErrorResponse;
import com.personalfinance.tracker.service.InputHygiene;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.NoHandlerFoundException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Centralized @RestControllerAdvice translating domain, validation, and transport
 * exceptions into a uniform ApiErrorResponse with MDC traceId and zero stack-trace leaks.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(InvalidFilterException.class)
    public ResponseEntity<ApiErrorResponse> handleInvalidFilter(
            InvalidFilterException ex,
            HttpServletRequest request
    ) {
        log.warn("Rejected invalid filter on path={} message={}",
                InputHygiene.safeForLog(request.getRequestURI()),
                InputHygiene.safeForLog(ex.getMessage()));
        return build(ex.getErrorCode(), ex.getMessage(), request, ex.getDetails());
    }

    @ExceptionHandler(RecordNotFoundException.class)
    public ResponseEntity<ApiErrorResponse> handleRecordNotFound(
            RecordNotFoundException ex,
            HttpServletRequest request
    ) {
        log.info("Record lookup miss id={} path={}",
                ex.getRecordId(),
                InputHygiene.safeForLog(request.getRequestURI()));
        return build(ex.getErrorCode(), ex.getMessage(), request, Map.of("recordId", String.valueOf(ex.getRecordId())));
    }

    @ExceptionHandler(DatasetLimitExceededException.class)
    public ResponseEntity<ApiErrorResponse> handleDatasetLimitExceeded(
            DatasetLimitExceededException ex,
            HttpServletRequest request
    ) {
        log.warn("Dataset limit exceeded requested={} maxAllowed={} path={}",
                ex.getRequested(),
                ex.getMaxAllowed(),
                InputHygiene.safeForLog(request.getRequestURI()));
        Map<String, String> details = new LinkedHashMap<>();
        details.put("requestedSize", String.valueOf(ex.getRequested()));
        details.put("maxAllowedSize", String.valueOf(ex.getMaxAllowed()));
        return build(ex.getErrorCode(), ex.getMessage(), request, details);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiErrorResponse> handleValidation(
            MethodArgumentNotValidException ex,
            HttpServletRequest request
    ) {
        Map<String, String> details = new LinkedHashMap<>();
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            details.put(
                    InputHygiene.safeForLog(fieldError.getField()),
                    InputHygiene.safeForLog(fieldError.getDefaultMessage())
            );
        }
        log.warn("Request validation failed fieldCount={} path={}",
                details.size(),
                InputHygiene.safeForLog(request.getRequestURI()));
        return build(ErrorCode.VALIDATION_FAILED, ErrorCode.VALIDATION_FAILED.getDefaultMessage(), request, details);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiErrorResponse> handleConstraintViolation(
            ConstraintViolationException ex,
            HttpServletRequest request
    ) {
        Map<String, String> details = new LinkedHashMap<>();
        ex.getConstraintViolations().forEach(violation ->
                details.put(
                        InputHygiene.safeForLog(violation.getPropertyPath().toString()),
                        InputHygiene.safeForLog(violation.getMessage())
                )
        );
        log.warn("Constraint violation count={} path={}",
                details.size(),
                InputHygiene.safeForLog(request.getRequestURI()));
        return build(ErrorCode.VALIDATION_FAILED, ErrorCode.VALIDATION_FAILED.getDefaultMessage(), request, details);
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiErrorResponse> handleTypeMismatch(
            MethodArgumentTypeMismatchException ex,
            HttpServletRequest request
    ) {
        String paramName = InputHygiene.safeForLog(ex.getName());
        String expectedType = ex.getRequiredType() != null ? ex.getRequiredType().getSimpleName() : "valid type";
        Map<String, String> details = Map.of(paramName, "Expected value of type " + expectedType);
        log.warn("Parameter type mismatch name={} expected={} path={}",
                paramName,
                expectedType,
                InputHygiene.safeForLog(request.getRequestURI()));
        return build(ErrorCode.TYPE_MISMATCH, "Parameter '" + paramName + "' has an invalid value.", request, details);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiErrorResponse> handleMalformedJson(
            HttpMessageNotReadableException ex,
            HttpServletRequest request
    ) {
        log.warn("Malformed request payload on path={}",
                InputHygiene.safeForLog(request.getRequestURI()));
        return build(ErrorCode.MALFORMED_REQUEST, ErrorCode.MALFORMED_REQUEST.getDefaultMessage(), request, Map.of());
    }

    @ExceptionHandler(NoHandlerFoundException.class)
    public ResponseEntity<ApiErrorResponse> handleNoHandler(
            NoHandlerFoundException ex,
            HttpServletRequest request
    ) {
        log.info("No handler found method={} path={}",
                InputHygiene.safeForLog(ex.getHttpMethod()),
                InputHygiene.safeForLog(ex.getRequestURL()));
        return build(ErrorCode.ENDPOINT_NOT_FOUND, ErrorCode.ENDPOINT_NOT_FOUND.getDefaultMessage(), request, Map.of());
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiErrorResponse> handleMethodNotAllowed(
            HttpRequestMethodNotSupportedException ex,
            HttpServletRequest request
    ) {
        log.warn("Method not allowed method={} path={}",
                InputHygiene.safeForLog(ex.getMethod()),
                InputHygiene.safeForLog(request.getRequestURI()));
        return build(ErrorCode.METHOD_NOT_ALLOWED, ErrorCode.METHOD_NOT_ALLOWED.getDefaultMessage(), request, Map.of());
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiErrorResponse> handleUnexpected(
            Exception ex,
            HttpServletRequest request
    ) {
        // Log full diagnostic internally with traceId; NEVER leak exception message or stack trace to caller.
        log.error("Unhandled server exception on path={}",
                InputHygiene.safeForLog(request.getRequestURI()), ex);
        return build(ErrorCode.INTERNAL_ERROR, ErrorCode.INTERNAL_ERROR.getDefaultMessage(), request, Map.of());
    }

    private ResponseEntity<ApiErrorResponse> build(
            ErrorCode code,
            String message,
            HttpServletRequest request,
            Map<String, String> details
    ) {
        HttpStatus status = code.getStatus();
        String traceId = MDC.get(TraceIdFilter.MDC_TRACE_ID_KEY);
        if (traceId == null || traceId.isBlank()) {
            traceId = TraceIdFilter.resolveTraceId(null);
        }

        ApiErrorResponse body = new ApiErrorResponse(
                Instant.now(),
                status.value(),
                status.getReasonPhrase(),
                code.name(),
                message,
                InputHygiene.cleanAndClamp(request.getRequestURI(), 120),
                traceId,
                details == null ? Map.of() : details
        );

        return ResponseEntity
                .status(status)
                .header(TraceIdFilter.TRACE_ID_HEADER, traceId)
                .body(body);
    }
}
