package com.personalfinance.tracker.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Assigns or sanitizes an inbound X-Trace-Id header, binds it into SLF4J MDC,
 * echoes it on the HTTP response, and guarantees cleanup on exit.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class TraceIdFilter extends OncePerRequestFilter {

    public static final String TRACE_ID_HEADER = "X-Trace-Id";
    public static final String MDC_TRACE_ID_KEY = "traceId";

    private static final Logger log = LoggerFactory.getLogger(TraceIdFilter.class);
    private static final Pattern SAFE_TRACE_ID = Pattern.compile("^[a-zA-Z0-9._-]{8,64}$");

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String traceId = resolveTraceId(request.getHeader(TRACE_ID_HEADER));
        MDC.put(MDC_TRACE_ID_KEY, traceId);
        response.setHeader(TRACE_ID_HEADER, traceId);

        long startNanos = System.nanoTime();
        try {
            filterChain.doFilter(request, response);
        } finally {
            double durationMs = (System.nanoTime() - startNanos) / 1_000_000.0;
            log.info("HTTP {} {} completed status={} durationMs={}",
                    request.getMethod(),
                    request.getRequestURI(),
                    response.getStatus(),
                    String.format(java.util.Locale.ROOT, "%.2f", durationMs));
            MDC.remove(MDC_TRACE_ID_KEY);
        }
    }

    public static String resolveTraceId(String rawHeader) {
        if (rawHeader != null) {
            String trimmed = rawHeader.trim();
            if (SAFE_TRACE_ID.matcher(trimmed).matches()) {
                return trimmed;
            }
        }
        return "tr-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    }
}
