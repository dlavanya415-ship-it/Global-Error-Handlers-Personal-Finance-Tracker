package com.personalfinance.tracker;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.personalfinance.tracker.config.TraceIdFilter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class LedgerErrorHandlerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void summarySeeds75kDeterministicallyWithinBudget() throws Exception {
        MvcResult first = mockMvc.perform(get("/api/ledger/summary")
                        .header(TraceIdFilter.TRACE_ID_HEADER, "tr-budget-check-01"))
                .andExpect(status().isOk())
                .andExpect(header().string(TraceIdFilter.TRACE_ID_HEADER, "tr-budget-check-01"))
                .andExpect(jsonPath("$.datasetSize").value(75000))
                .andExpect(jsonPath("$.matchedCount").value(75000))
                .andExpect(jsonPath("$.seedWithinBudget").value(true))
                .andExpect(jsonPath("$.queryWithinBudget").value(true))
                .andExpect(jsonPath("$.traceId").value("tr-budget-check-01"))
                .andReturn();

        MvcResult second = mockMvc.perform(get("/api/ledger/summary"))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode a = objectMapper.readTree(first.getResponse().getContentAsString());
        JsonNode b = objectMapper.readTree(second.getResponse().getContentAsString());

        assertThat(a.get("totalIncome").decimalValue()).isEqualByComparingTo(b.get("totalIncome").decimalValue());
        assertThat(a.get("totalExpense").decimalValue()).isEqualByComparingTo(b.get("totalExpense").decimalValue());
        assertThat(a.get("netBalance").decimalValue()).isEqualByComparingTo(b.get("netBalance").decimalValue());
    }

    @Test
    void queryHygieneStripsControlCharsAndClampsLength() throws Exception {
        String hostileQuery = "  \u0000\r\nSalary\t\t" + "x".repeat(120);

        mockMvc.perform(get("/api/ledger/summary").param("q", hostileQuery))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.appliedQuery").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.startsWith("Salary"),
                        org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("\r")),
                        org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("\n"))
                )))
                .andExpect(result -> {
                    JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
                    assertThat(body.get("appliedQuery").asText().length()).isLessThanOrEqualTo(64);
                });
    }

    @Test
    void negativeMinAmountReturnsStructured400WithoutStackTrace() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/ledger/summary")
                        .param("minAmount", "-10.50")
                        .header(TraceIdFilter.TRACE_ID_HEADER, "tr-neg-amount-001"))
                .andExpect(status().isBadRequest())
                .andExpect(header().string(TraceIdFilter.TRACE_ID_HEADER, "tr-neg-amount-001"))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("INVALID_FILTER"))
                .andExpect(jsonPath("$.traceId").value("tr-neg-amount-001"))
                .andExpect(jsonPath("$.details.minAmount").exists())
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void invertedAmountRangeReturnsInvalidFilter() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/ledger/summary")
                        .param("minAmount", "500.00")
                        .param("maxAmount", "100.00"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_FILTER"))
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void missingRecordReturns404RecordNotFound() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/ledger/records/999999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404))
                .andExpect(jsonPath("$.code").value("RECORD_NOT_FOUND"))
                .andExpect(jsonPath("$.details.recordId").value("999999"))
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void seedAboveCapReturns413DatasetLimitExceeded() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/ledger/seed").param("size", "250000"))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.status").value(413))
                .andExpect(jsonPath("$.code").value("DATASET_LIMIT_EXCEEDED"))
                .andExpect(jsonPath("$.details.requestedSize").value("250000"))
                .andExpect(jsonPath("$.details.maxAllowedSize").value("100000"))
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void invalidCreatePayloadReturnsFieldValidationErrors() throws Exception {
        String payload = """
                {
                  "date": "2026-04-01",
                  "type": "EXPENSE",
                  "category": "",
                  "merchant": "Corner Shop",
                  "amount": -25.00
                }
                """;

        MvcResult result = mockMvc.perform(post("/api/ledger/records")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.details.category").exists())
                .andExpect(jsonPath("$.details.amount").exists())
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void malformedJsonReturns400MalformedRequest() throws Exception {
        MvcResult result = mockMvc.perform(post("/api/ledger/records")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"date\": invalid"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST"))
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void parameterTypeMismatchReturns400TypeMismatch() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/ledger/records/not-a-number"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("TYPE_MISMATCH"))
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void unsupportedMethodReturns405() throws Exception {
        MvcResult result = mockMvc.perform(delete("/api/ledger/summary"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"))
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void unknownEndpointReturns404EndpointNotFound() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/ledger/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ENDPOINT_NOT_FOUND"))
                .andReturn();

        assertNoStackTraceLeak(result.getResponse().getContentAsString());
    }

    @Test
    void unsafeTraceIdHeaderIsReplacedWithSafeGeneratedId() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/ledger/health")
                        .header(TraceIdFilter.TRACE_ID_HEADER, "bad\r\nheader injection"))
                .andExpect(status().isOk())
                .andReturn();

        String echoed = result.getResponse().getHeader(TraceIdFilter.TRACE_ID_HEADER);
        assertThat(echoed).isNotNull().matches("^tr-[a-f0-9]{16}$");
    }

    private void assertNoStackTraceLeak(String json) {
        assertThat(json)
                .doesNotContain("stackTrace")
                .doesNotContain("java.lang.")
                .doesNotContain("org.springframework.")
                .doesNotContain("at com.personalfinance.");
    }
}
