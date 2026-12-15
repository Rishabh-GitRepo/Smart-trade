package com.tih.core.paper;

import com.tih.core.paper.PaperDtos.AccountDto;
import com.tih.core.paper.PaperDtos.AccountSummaryDto;
import com.tih.core.paper.PaperDtos.CreateAccountRequest;
import com.tih.core.paper.PaperDtos.FundingSettlementRequest;
import com.tih.core.paper.PaperDtos.MarkPriceRequest;
import com.tih.core.paper.PaperDtos.OrderDto;
import com.tih.core.paper.PaperDtos.PlaceOrderRequest;
import com.tih.core.paper.PaperDtos.PlaceOrderResult;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/paper")
public class PaperTradingController {

    private final PaperExecutionService service;

    public PaperTradingController(PaperExecutionService service) {
        this.service = service;
    }

    @GetMapping("/accounts")
    public List<AccountDto> listAccounts(Authentication auth) {
        return service.listOrCreateDefaultAccounts(UUID.fromString(auth.getName()));
    }

    @PostMapping("/accounts")
    @ResponseStatus(HttpStatus.CREATED)
    public AccountDto createAccount(Authentication auth, @Valid @RequestBody CreateAccountRequest request) {
        return service.createAccount(UUID.fromString(auth.getName()), request);
    }

    @GetMapping("/accounts/{accountId}/summary")
    public AccountSummaryDto getAccountSummary(Authentication auth, @PathVariable UUID accountId) {
        return service.getAccountSummary(UUID.fromString(auth.getName()), accountId);
    }

    @PostMapping("/orders")
    public PlaceOrderResult placeOrder(
            Authentication auth,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody PlaceOrderRequest request) {
        return service.placeOrder(UUID.fromString(auth.getName()), request, idempotencyKey);
    }

    @DeleteMapping("/orders/{orderId}")
    public OrderDto cancelOrder(Authentication auth, @PathVariable UUID orderId) {
        return service.cancelOrder(UUID.fromString(auth.getName()), orderId);
    }

    @PostMapping("/positions/{positionId}/close")
    public PlaceOrderResult closePosition(Authentication auth, @PathVariable UUID positionId) {
        return service.closePosition(UUID.fromString(auth.getName()), positionId);
    }

    @PostMapping("/accounts/{accountId}/evaluate")
    public AccountSummaryDto evaluateMarkPrice(
            Authentication auth,
            @PathVariable UUID accountId,
            @Valid @RequestBody MarkPriceRequest request) {
        return service.evaluateMarkPrice(UUID.fromString(auth.getName()), accountId, request);
    }

    @PostMapping("/accounts/{accountId}/funding")
    public AccountSummaryDto applyFundingSettlement(
            Authentication auth,
            @PathVariable UUID accountId,
            @Valid @RequestBody FundingSettlementRequest request) {
        return service.applyFundingSettlement(UUID.fromString(auth.getName()), accountId, request);
    }
}
