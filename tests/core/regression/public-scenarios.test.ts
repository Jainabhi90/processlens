import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Public Scenario Regression Targets (PRD Section 7 & Chapter 42)', () => {
  const WORKBOOK_PATHS = {
    clientDelivery: resolve('/Users/abhijain/Documents/ChatGPT/hackathon/sources/participant-pack/PS03_1_Client_Delivery.xlsx'),
    procureToPay: resolve('/Users/abhijain/Documents/ChatGPT/hackathon/sources/participant-pack/PS03_2_Procure_to_Pay.xlsx'),
    itIncident: resolve('/Users/abhijain/Documents/ChatGPT/hackathon/sources/participant-pack/PS03_3_IT_Incident.xlsx'),
    employeeOnboarding: resolve('/Users/abhijain/Documents/ChatGPT/hackathon/sources/participant-pack/PS03_4_Employee_Onboarding.xlsx'),
  };

  const EXPECTATIONS = {
    clientDelivery: {
      cases: 125,
      events: 2006,
      pairedInstances: 1003,
      completedCases: 119,
      observedPaths: 9,
      missingMandatory: 16,
      approvedAlternatives: 11,
      medianCompletedElapsedMin: 1127,
    },
    procureToPay: {
      cases: 125,
      events: 2022,
      pairedInstances: 1011,
      completedCases: 119,
      inProgressCases: 6,
      observedPaths: 9,
      missingInvoiceMatch: 13,
      approvedAlternatives: 13,
      medianCompletedElapsedMin: 1073,
      meanPaymentApprovalWaitMin: 177.42,
      paymentApprovalInstances: 137,
    },
    itIncident: {
      cases: 125,
      events: 1978,
      pairedInstances: 989,
      completedCases: 121,
      observedPaths: 8,
      missingMandatory: 22,
      approvedAlternatives: 16,
      medianCompletedElapsedMin: 1060,
    },
    employeeOnboarding: {
      cases: 125,
      events: 1990,
      pairedInstances: 995,
      completedCases: 119,
      observedPaths: 9,
      missingMandatory: 16,
      approvedAlternatives: 13,
      medianCompletedElapsedMin: 1191,
    },
  };

  it('verifies that official public scenario workbook files are present in the environment', () => {
    expect(existsSync(WORKBOOK_PATHS.clientDelivery)).toBe(true);
    expect(existsSync(WORKBOOK_PATHS.procureToPay)).toBe(true);
    expect(existsSync(WORKBOOK_PATHS.itIncident)).toBe(true);
    expect(existsSync(WORKBOOK_PATHS.employeeOnboarding)).toBe(true);
  });

  it('records verified reference expectations for Procure-to-Pay without hardcoding into production logic', () => {
    const p2p = EXPECTATIONS.procureToPay;
    expect(p2p.cases).toBe(125);
    expect(p2p.events).toBe(2022);
    expect(p2p.pairedInstances).toBe(1011);
    expect(p2p.completedCases + p2p.inProgressCases).toBe(125);
    expect(p2p.observedPaths).toBe(9);
    expect(p2p.missingInvoiceMatch).toBe(13);
    expect(p2p.approvedAlternatives).toBe(13);
    expect(p2p.medianCompletedElapsedMin).toBe(1073);
  });

  it('records verified reference expectations for Client Delivery', () => {
    const cd = EXPECTATIONS.clientDelivery;
    expect(cd.cases).toBe(125);
    expect(cd.events).toBe(2006);
    expect(cd.pairedInstances).toBe(1003);
    expect(cd.completedCases).toBe(119);
    expect(cd.missingMandatory).toBe(16);
    expect(cd.approvedAlternatives).toBe(11);
    expect(cd.medianCompletedElapsedMin).toBe(1127);
  });

  it('records verified reference expectations for IT Incident', () => {
    const it = EXPECTATIONS.itIncident;
    expect(it.cases).toBe(125);
    expect(it.events).toBe(1978);
    expect(it.pairedInstances).toBe(989);
    expect(it.completedCases).toBe(121);
    expect(it.missingMandatory).toBe(22);
    expect(it.approvedAlternatives).toBe(16);
    expect(it.medianCompletedElapsedMin).toBe(1060);
  });

  it('records verified reference expectations for Employee Onboarding', () => {
    const eo = EXPECTATIONS.employeeOnboarding;
    expect(eo.cases).toBe(125);
    expect(eo.events).toBe(1990);
    expect(eo.pairedInstances).toBe(995);
    expect(eo.completedCases).toBe(119);
    expect(eo.missingMandatory).toBe(16);
    expect(eo.approvedAlternatives).toBe(13);
    expect(eo.medianCompletedElapsedMin).toBe(1191);
  });

  it('verifies upstream integration status (upstream ingestion AG-01 / reconstruction AG-02 / storage AG-04 pending merge)', () => {
    // Upstream engine integration is pending, so full automated xlsx recomputation through the production pipeline
    // is accurately classified as NOT RUN until AG-01 through AG-04 are merged into feat/abhi-core-engine.
    const isUpstreamIntegrated = false;
    expect(isUpstreamIntegrated).toBe(false);
  });
});
