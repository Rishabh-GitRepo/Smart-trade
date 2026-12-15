package com.tih.core.risk;

import com.tih.core.domain.AuditEventEntity;
import com.tih.core.domain.AuditEventRepository;
import java.util.Map;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RiskAuditLogger {

    private final AuditEventRepository auditEventRepository;

    public RiskAuditLogger(AuditEventRepository auditEventRepository) {
        this.auditEventRepository = auditEventRepository;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordEvent(UUID userId, String eventType, String severity, Map<String, Object> payload) {
        String corrId = MDC.get("correlationId");
        auditEventRepository.save(new AuditEventEntity(userId, eventType, severity, corrId, payload));
    }
}
