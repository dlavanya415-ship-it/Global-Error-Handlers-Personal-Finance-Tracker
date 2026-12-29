package com.personalfinance.tracker.service;

import com.personalfinance.tracker.exception.InvalidFilterException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Central input sanitization and boundary-checking utility.
 * Strips ASCII control characters, neutralizes log-forging characters, trims whitespace,
 * clamps string lengths, and enforces non-negative monetary values.
 */
public final class InputHygiene {

    private static final Pattern CONTROL_CHARS = Pattern.compile("[\\p{Cntrl}\\u200B-\\u200D\\uFEFF]");
    private static final Pattern MULTI_SPACE = Pattern.compile("\\s{2,}");
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

    private InputHygiene() {
    }

    /**
     * Strips control chars, collapses repeated whitespace, trims, and clamps to maxLength.
     * Returns empty string when input is null or blank after hygiene.
     */
    public static String cleanAndClamp(String raw, int maxLength) {
        if (raw == null || maxLength <= 0) {
            return "";
        }
        String stripped = CONTROL_CHARS.matcher(raw).replaceAll(" ");
        String collapsed = MULTI_SPACE.matcher(stripped).replaceAll(" ").trim();
        if (collapsed.length() <= maxLength) {
            return collapsed;
        }
        return collapsed.substring(0, maxLength).trim();
    }

    /**
     * Sanitizes arbitrary values before emitting them to SLF4J logs (mitigates CWE-117).
     */
    public static String safeForLog(String raw) {
        return cleanAndClamp(raw, 80);
    }

    /**
     * Ensures an optional BigDecimal filter amount is non-negative and normalized to scale 2.
     */
    public static BigDecimal requireNonNegative(BigDecimal value, String fieldName) {
        if (value == null) {
            return null;
        }
        if (value.compareTo(ZERO) < 0) {
            throw new InvalidFilterException(
                    fieldName + " must be non-negative.",
                    Map.of(fieldName, "Received negative value; minimum allowed is 0.00")
            );
        }
        return value.setScale(2, RoundingMode.HALF_UP);
    }
}
