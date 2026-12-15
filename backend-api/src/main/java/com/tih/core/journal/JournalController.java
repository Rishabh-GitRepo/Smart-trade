package com.tih.core.journal;

import com.tih.core.journal.JournalDtos.ChartCommentDto;
import com.tih.core.journal.JournalDtos.CreateChartCommentRequest;
import com.tih.core.journal.JournalDtos.JournalEntryDto;
import com.tih.core.journal.JournalDtos.PortfolioAnalyticsDto;
import com.tih.core.journal.JournalDtos.UpdateJournalEntryRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/journal")
public class JournalController {

    private final JournalAnalyticsService service;

    public JournalController(JournalAnalyticsService service) {
        this.service = service;
    }

    @GetMapping("/accounts/{accountId}/entries")
    public List<JournalEntryDto> listEntries(Authentication auth, @PathVariable UUID accountId) {
        return service.listEntries(UUID.fromString(auth.getName()), accountId);
    }

    @PatchMapping("/entries/{entryId}")
    public JournalEntryDto updateEntry(
            Authentication auth,
            @PathVariable UUID entryId,
            @Valid @RequestBody UpdateJournalEntryRequest request) {
        return service.updateEntry(UUID.fromString(auth.getName()), entryId, request);
    }

    @GetMapping("/accounts/{accountId}/analytics")
    public PortfolioAnalyticsDto getAnalytics(Authentication auth, @PathVariable UUID accountId) {
        return service.computeAnalytics(UUID.fromString(auth.getName()), accountId);
    }

    @GetMapping("/comments")
    public List<ChartCommentDto> listComments(
            Authentication auth,
            @RequestParam(required = false) String symbol) {
        return service.listComments(UUID.fromString(auth.getName()), symbol);
    }

    @PostMapping("/comments")
    @ResponseStatus(HttpStatus.CREATED)
    public ChartCommentDto addComment(
            Authentication auth,
            @Valid @RequestBody CreateChartCommentRequest request) {
        return service.addComment(UUID.fromString(auth.getName()), request);
    }

    @PatchMapping("/comments/{commentId}/toggle")
    public ChartCommentDto toggleCommentResolved(
            Authentication auth,
            @PathVariable UUID commentId) {
        return service.toggleCommentResolved(UUID.fromString(auth.getName()), commentId);
    }

    @DeleteMapping("/comments/{commentId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteComment(Authentication auth, @PathVariable UUID commentId) {
        service.deleteComment(UUID.fromString(auth.getName()), commentId);
    }
}
