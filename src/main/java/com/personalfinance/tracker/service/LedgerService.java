package com.personalfinance.tracker.service;

import com.personalfinance.tracker.config.AppProperties;
import com.personalfinance.tracker.config.TraceIdFilter;
import com.personalfinance.tracker.exception.DatasetLimitExceededException;
import com.personalfinance.tracker.exception.InvalidFilterException;
import com.personalfinance.tracker.exception.RecordNotFoundException;
import com.personalfinance.tracker.model.CreateRecordRequest;
import com.personalfinance.tracker.model.LedgerRecord;
import com.personalfinance.tracker.model.LedgerSummaryResponse;
import com.personalfinance.tracker.model.TransactionType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Deterministic personal finance ledger supporting 75,000-record seeding,
 * strict input hygiene, BigDecimal aggregation, and nanosecond timing budgets.
 */
@Service
public class LedgerService {

    private static final Logger log = LoggerFactory.getLogger(LedgerService.class);

    private static final String[] INCOME_CATEGORIES = {
            "Salary", "Freelance", "Dividends", "Refund", "Bonus"
    };
    private static final String[] EXPENSE_CATEGORIES = {
            "Housing", "Groceries", "Utilities", "Transit", "Healthcare", "Dining", "Software", "Insurance"
    };
    private static final String[] INCOME_MERCHANTS = {
            "Northwind Payroll", "Acme Consulting", "Vanguard Distribution", "Direct Deposit", "Meridian Bonus"
    };
    private static final String[] EXPENSE_MERCHANTS = {
            "Harbor Apartments", "FreshMart", "Metro Grid", "City Transit", "Wellness Clinic",
            "Bistro 42", "CloudStack", "Shield Mutual", "Corner Roasters", "Green Leaf Market"
    };

    private static final LocalDate BASE_DATE = LocalDate.of(2025, 1, 1);

    private final AppProperties properties;
    private final AtomicReference<LedgerState> stateRef = new AtomicReference<>();
    private final AtomicLong nextId = new AtomicLong(1);

    public LedgerService(AppProperties properties) {
        this.properties = properties;
        seed(properties.dataset().defaultSize());
    }

    public synchronized LedgerSummaryResponse seed(int requestedSize) {
        int maxCap = properties.dataset().maxSize();
        if (requestedSize <= 0) {
            throw new InvalidFilterException(
                    "Dataset size must be greater than zero.",
                    Map.of("size", "Expected value between 1 and " + maxCap)
            );
        }
        if (requestedSize > maxCap) {
            throw new DatasetLimitExceededException(requestedSize, maxCap);
        }

        long startNanos = System.nanoTime();
        Random random = new Random(properties.dataset().seedValue());
        List<LedgerRecord> generated = new ArrayList<>(requestedSize);

        for (int i = 1; i <= requestedSize; i++) {
            boolean isIncome = random.nextInt(100) < 22;
            TransactionType type = isIncome ? TransactionType.INCOME : TransactionType.EXPENSE;
            String category = isIncome
                    ? INCOME_CATEGORIES[random.nextInt(INCOME_CATEGORIES.length)]
                    : EXPENSE_CATEGORIES[random.nextInt(EXPENSE_CATEGORIES.length)];
            String merchant = isIncome
                    ? INCOME_MERCHANTS[random.nextInt(INCOME_MERCHANTS.length)]
                    : EXPENSE_MERCHANTS[random.nextInt(EXPENSE_MERCHANTS.length)];

            long cents = isIncome
                    ? 15000L + random.nextInt(485000)
                    : 450L + random.nextInt(64550);
            BigDecimal amount = BigDecimal.valueOf(cents, 2);
            LocalDate date = BASE_DATE.plusDays(random.nextInt(700));
            String note = isIncome ? "Scheduled credit #" + i : "Card settlement #" + i;

            generated.add(new LedgerRecord(i, date, type, category, merchant, amount, note));
        }

        double seedMs = roundMs((System.nanoTime() - startNanos) / 1_000_000.0);
        nextId.set(requestedSize + 1L);
        stateRef.set(new LedgerState(List.copyOf(generated), seedMs));

        log.info("Seeded ledger datasetSize={} seedMs={} budgetMs={} withinBudget={}",
                requestedSize,
                seedMs,
                properties.budgets().seedMs(),
                seedMs <= properties.budgets().seedMs());

        return summarize(null, null, null, null, null, properties.query().defaultPageSize());
    }

    public LedgerSummaryResponse summarize(
            String rawQuery,
            TransactionType type,
            String rawCategory,
            BigDecimal rawMinAmount,
            BigDecimal rawMaxAmount,
            Integer rawLimit
    ) {
        String query = InputHygiene.cleanAndClamp(rawQuery, properties.query().maxLength());
        String category = InputHygiene.cleanAndClamp(rawCategory, 40);
        BigDecimal minAmount = InputHygiene.requireNonNegative(rawMinAmount, "minAmount");
        BigDecimal maxAmount = InputHygiene.requireNonNegative(rawMaxAmount, "maxAmount");

        if (minAmount != null && maxAmount != null && minAmount.compareTo(maxAmount) > 0) {
            throw new InvalidFilterException(
                    "minAmount cannot be greater than maxAmount.",
                    Map.of("minAmount", minAmount.toPlainString(), "maxAmount", maxAmount.toPlainString())
            );
        }

        int pageLimit = normalizeLimit(rawLimit);
        String queryLower = query.toLowerCase(Locale.ROOT);
        String categoryLower = category.toLowerCase(Locale.ROOT);

        LedgerState state = stateRef.get();
        List<LedgerRecord> records = state.records();

        long startNanos = System.nanoTime();
        BigDecimal totalIncome = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        BigDecimal totalExpense = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        int matchedCount = 0;
        List<LedgerRecord> sample = new ArrayList<>(pageLimit);

        for (LedgerRecord record : records) {
            if (!matches(record, queryLower, type, categoryLower, minAmount, maxAmount)) {
                continue;
            }
            matchedCount++;
            if (record.type() == TransactionType.INCOME) {
                totalIncome = totalIncome.add(record.amount());
            } else {
                totalExpense = totalExpense.add(record.amount());
            }
            if (sample.size() < pageLimit) {
                sample.add(record);
            }
        }

        BigDecimal netBalance = totalIncome.subtract(totalExpense);
        double queryMs = roundMs((System.nanoTime() - startNanos) / 1_000_000.0);

        boolean seedWithinBudget = state.seedMs() <= properties.budgets().seedMs();
        boolean queryWithinBudget = queryMs <= properties.budgets().queryMs();

        log.debug("Aggregated ledger matchedCount={} datasetSize={} queryMs={} query='{}'",
                matchedCount,
                records.size(),
                queryMs,
                InputHygiene.safeForLog(query));

        return new LedgerSummaryResponse(
                records.size(),
                matchedCount,
                totalIncome,
                totalExpense,
                netBalance,
                state.seedMs(),
                queryMs,
                properties.budgets().seedMs(),
                properties.budgets().queryMs(),
                seedWithinBudget,
                queryWithinBudget,
                query,
                sample,
                currentTraceId()
        );
    }

    public LedgerRecord findById(long id) {
        if (id <= 0) {
            throw new InvalidFilterException(
                    "Record id must be a positive integer.",
                    Map.of("id", String.valueOf(id))
            );
        }
        LedgerState state = stateRef.get();
        // Fast path for sequentially seeded deterministic records
        int approxIndex = (int) (id - 1);
        List<LedgerRecord> records = state.records();
        if (approxIndex >= 0 && approxIndex < records.size() && records.get(approxIndex).id() == id) {
            return records.get(approxIndex);
        }
        return records.stream()
                .filter(r -> r.id() == id)
                .findFirst()
                .orElseThrow(() -> new RecordNotFoundException(id));
    }

    public synchronized LedgerRecord addRecord(CreateRecordRequest request) {
        LedgerState state = stateRef.get();
        int maxCap = properties.dataset().maxSize();
        if (state.records().size() >= maxCap) {
            throw new DatasetLimitExceededException(state.records().size() + 1, maxCap);
        }

        String category = InputHygiene.cleanAndClamp(request.category(), 40);
        String merchant = InputHygiene.cleanAndClamp(request.merchant(), 64);
        String note = InputHygiene.cleanAndClamp(request.note(), 120);
        BigDecimal amount = InputHygiene.requireNonNegative(request.amount(), "amount");

        if (category.isEmpty() || merchant.isEmpty()) {
            throw new InvalidFilterException(
                    "category and merchant must contain visible characters after sanitization.",
                    Map.of("category", category, "merchant", merchant)
            );
        }

        LedgerRecord created = new LedgerRecord(
                nextId.getAndIncrement(),
                request.date(),
                request.type(),
                category,
                merchant,
                amount,
                note
        );

        List<LedgerRecord> updated = new ArrayList<>(state.records().size() + 1);
        updated.addAll(state.records());
        updated.add(created);
        stateRef.set(new LedgerState(List.copyOf(updated), state.seedMs()));

        log.info("Created ledger record id={} type={} category={} amount={}",
                created.id(), created.type(), InputHygiene.safeForLog(created.category()), created.amount());
        return created;
    }

    private int normalizeLimit(Integer rawLimit) {
        if (rawLimit == null) {
            return properties.query().defaultPageSize();
        }
        if (rawLimit <= 0) {
            throw new InvalidFilterException(
                    "limit must be greater than zero.",
                    Map.of("limit", String.valueOf(rawLimit))
            );
        }
        return Math.min(rawLimit, properties.query().maxPageSize());
    }

    private boolean matches(
            LedgerRecord record,
            String queryLower,
            TransactionType type,
            String categoryLower,
            BigDecimal minAmount,
            BigDecimal maxAmount
    ) {
        if (type != null && record.type() != type) {
            return false;
        }
        if (!categoryLower.isEmpty() && !record.category().toLowerCase(Locale.ROOT).equals(categoryLower)) {
            return false;
        }
        if (minAmount != null && record.amount().compareTo(minAmount) < 0) {
            return false;
        }
        if (maxAmount != null && record.amount().compareTo(maxAmount) > 0) {
            return false;
        }
        if (!queryLower.isEmpty()) {
            return record.merchant().toLowerCase(Locale.ROOT).contains(queryLower)
                    || record.category().toLowerCase(Locale.ROOT).contains(queryLower)
                    || record.note().toLowerCase(Locale.ROOT).contains(queryLower);
        }
        return true;
    }

    private static double roundMs(double value) {
        return Math.round(value * 100.0) / 100.0;
    }

    private static String currentTraceId() {
        String id = MDC.get(TraceIdFilter.MDC_TRACE_ID_KEY);
        return (id == null || id.isBlank()) ? "none" : id;
    }

    private record LedgerState(List<LedgerRecord> records, double seedMs) {
    }
}
