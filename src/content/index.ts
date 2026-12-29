import type { CaseStudy, Localized, OtherSystem, SiteCopy } from '../contracts.ts';
import { schoolTransportEn } from './cases/school-transport.en.ts';
import { schoolTransportPt } from './cases/school-transport.pt.ts';
import { fleetTelemetryEn } from './cases/fleet-telemetry.en.ts';
import { fleetTelemetryPt } from './cases/fleet-telemetry.pt.ts';
import { publicAuctionEn } from './cases/public-auction.en.ts';
import { publicAuctionPt } from './cases/public-auction.pt.ts';
import { tenderAssistantEn } from './cases/tender-assistant.en.ts';
import { tenderAssistantPt } from './cases/tender-assistant.pt.ts';
import { offlineFinanceEn } from './cases/offline-finance.en.ts';
import { offlineFinancePt } from './cases/offline-finance.pt.ts';
import { othersEn } from './others.en.ts';
import { othersPt } from './others.pt.ts';
import { siteEn } from './site.en.ts';
import { sitePt } from './site.pt.ts';

export const site: Localized<SiteCopy> = { en: siteEn, pt: sitePt };

/** One entry per case, in the order of the page. A case without its translation does not compile. */
const STUDIES: { readonly [Key in CaseStudy['key']]: Localized<CaseStudy & { readonly key: Key }> } = {
  'school-transport': { en: schoolTransportEn, pt: schoolTransportPt },
  'fleet-telemetry': { en: fleetTelemetryEn, pt: fleetTelemetryPt },
  'public-auction': { en: publicAuctionEn, pt: publicAuctionPt },
  'tender-assistant': { en: tenderAssistantEn, pt: tenderAssistantPt },
  'offline-finance': { en: offlineFinanceEn, pt: offlineFinancePt },
};

export const cases: Localized<readonly CaseStudy[]> = {
  en: Object.values(STUDIES).map((study) => study.en),
  pt: Object.values(STUDIES).map((study) => study.pt),
};

export const others: Localized<readonly OtherSystem[]> = { en: othersEn, pt: othersPt };
