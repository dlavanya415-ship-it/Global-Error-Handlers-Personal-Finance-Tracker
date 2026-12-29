package com.personalfinance.tracker.controller;

import com.personalfinance.tracker.config.TraceIdFilter;
import com.personalfinance.tracker.model.CreateRecordRequest;
import com.personalfinance.tracker.model.LedgerRecord;
import com.personalfinance.tracker.model.LedgerSummaryResponse;
import com.personalfinance.tracker.model.TransactionType;
import com.personalfinance.tracker.service.LedgerService;
import jakarta.validation.Valid;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.Map;

@RestController
@RequestMapping("/api/ledger")
public class LedgerController {

    private final LedgerService ledgerService;

    public LedgerController(LedgerService ledgerService) {
        this.ledgerService = ledgerService;
    }

    @GetMapping("/summary")
    public LedgerSummaryResponse summary(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) TransactionType type,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) BigDecimal minAmount,
            @RequestParam(required = false) BigDecimal maxAmount,
            @RequestParam(required = false) Integer limit
    ) {
        return ledgerService.summarize(q, type, category, minAmount, maxAmount, limit);
    }

    @GetMapping("/records/{id}")
    public LedgerRecord getRecord(@PathVariable long id) {
        return ledgerService.findById(id);
    }

    @PostMapping("/records")
    public ResponseEntity<LedgerRecord> createRecord(@Valid @RequestBody CreateRecordRequest request) {
        LedgerRecord created = ledgerService.addRecord(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PostMapping("/seed")
    public LedgerSummaryResponse reseed(@RequestParam int size) {
        return ledgerService.seed(size);
    }

    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of(
                "status", "UP",
                "traceId", String.valueOf(MDC.get(TraceIdFilter.MDC_TRACE_ID_KEY))
        );
    }
}
