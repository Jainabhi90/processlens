# Shared filtering and XML dependency handoff

Owner: central integration lead. Consumers: AG-04 case list/service, AG-05 export, Arya analytics and simulation. Do not independently reimplement the predicate or change dependencies. Child PRs keep their existing targets.

`src/contracts/filters.ts`, re-exported from `src/contracts`, publishes:

```ts
matchesCaseFilter(result: DeepReadonly<CaseResult>, input: DeepReadonly<CaseInput> | undefined, filter: Readonly<CohortFilter>): boolean
compareCaseIds(a: {readonly caseId:string}, b: {readonly caseId:string}): number
selectCaseCohort(cases: DeepReadonly<CaseResult[]>, inputs: DeepReadonly<CaseInput[]>, filter: Readonly<CohortFilter>): CaseResult[]
```

Validate requests with the existing shared schemas before selection. Use CohortFilter without page/pageSize. All clauses are ANDed. Status comes from CaseResult and matches exactly. Priority, complexity, site and channel match CaseInput exactly, with no trimming or case conversion. Missing case metadata cannot satisfy a metadata filter. `variant` is exactly `JSON.stringify(result.path)`, preserving order and repetitions. `q` is a case-insensitive substring of caseId only, with no implicit trimming or searching activity, route, flags or status. Unknown query parameters still reject at the HTTP boundary.

selectCaseCohort returns all matching records in code-unit case-ID order, with defensive copies. Compute total from this full array, then paginate only a case-list response. Analytics, simulation and export use the full cohort. compareCaseIds never uses localeCompare. The caller supplies one dataset-scoped snapshot and case-input array; helpers do not combine datasets or query storage.

AG-04 may keep its public filterCases wrapper but must delegate selection to this helper and then paginate. AG-05 must import the same predicate or selectCaseCohort, retaining only an alias if compatibility requires it. Arya must use the same service/cohort selection before analytics. No changes to frozen domain fields or filter semantics are authorized.

## Approved XML parser

`saxes` is pinned as a direct runtime dependency at 6.0.0 (ISC, Node >=12.22.7; project Node 22.23.3). It supplies namespace-aware, well-formed XML parsing and built-in TypeScript declarations. This is justified by the independently reproduced malformed-XML acceptance; no agent needs to edit package.json or the lockfile.

AG-01 must consume the validated parser rather than merely checking closing-tag strings. Configure namespace support, fail the workbook on every parser error, and explicitly reject DOCTYPE declarations and unsupported entities. The parser is not the ZIP resource policy: retain actual decompressed byte limits, archive-path and relationship validation, formula/external/macro rejection, bounded records, source provenance and calendar/date-system checks. Do not parse unbounded decompressed input or swallow errors and continue normalization. Direct dependency approval does not accept an ingestion implementation or imply public/unsafe-workbook acceptance.

The exact published base commit is supplied on PRs #4, #7 and #8 once checks pass. Merge that base non-destructively; preserve existing implementation commits and uncommitted work.
