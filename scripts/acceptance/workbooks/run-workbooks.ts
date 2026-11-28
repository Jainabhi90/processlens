import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDatabase, setDatabase } from '../../../src/server/database';
import { DatasetService } from '../../../src/server/datasets/service';
import { POST as postDatasets } from '../../../src/app/api/v1/datasets/route';
import {
  OFFICIAL_WORKBOOK_EXPECTATIONS,
  UNSEEN_WORKBOOK_EXPECTATION,
  buildUnseenWorkbookFixture,
} from '../../../tests/acceptance/fixtures/ag03';

interface RunnerSummary {
  timestamp: string;
  officialResults: {
    scenario: string;
    filename: string;
    status: number;
    cases: number;
    events: number;
    pairs: number;
    completed: number;
    paths: number;
    missingMandatory: number;
    approvedAlternatives: number;
    medianElapsedMin: number;
    passed: boolean;
  }[];
  unseenResult: {
    scenario: string;
    datasetName: string;
    cases: number;
    events: number;
    passed: boolean;
  };
  allPassed: boolean;
}

export async function runWorkbooksAcceptance(): Promise<RunnerSummary> {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'processlens-c23-script-'));
  const dbPath = path.join(tempDir, 'processlens.sqlite');
  const db = createDatabase(dbPath);
  setDatabase(db);

  const officialResults: RunnerSummary['officialResults'] = [];

  try {
    const publicDir = path.resolve('tests/fixtures/public');
    const service = new DatasetService(() => db);

    for (const ref of OFFICIAL_WORKBOOK_EXPECTATIONS) {
      const fileBytes = readFileSync(path.join(publicDir, ref.filename));
      const formData = new FormData();
      formData.append('scenario', ref.scenario);
      formData.append('file', new Blob([fileBytes]), ref.filename);

      const uploadRes = await postDatasets(new Request('http://localhost:3000/api/v1/datasets', {
        method: 'POST',
        body: formData,
      }));

      const body = await uploadRes.json();
      const datasetId = body.meta.datasetId;
      const snapshot = (await service.getDatasetSnapshot(datasetId))!;
      const cases = snapshot.snapshot.cases;

      const pairs = cases.reduce(
        (sum, c) => sum + c.activities.filter((a) => a.startMs !== null && a.endMs !== null).length,
        0
      );
      const completed = cases.filter((c) => c.status === 'Completed').length;
      const paths = new Set(cases.map((c) => JSON.stringify(c.path))).size;
      const gaps = cases.filter((c) => c.flags.includes('MISSING_MANDATORY')).length;
      const alternatives = cases.filter((c) => c.flags.includes('APPROVED_ALTERNATIVE')).length;
      const elapsedSorted = cases
        .filter((c) => c.status === 'Completed')
        .map((c) => c.elapsedMin!)
        .sort((a, b) => a - b);
      const median = elapsedSorted[Math.floor(elapsedSorted.length / 2)];

      const passed =
        uploadRes.status === 201 &&
        cases.length === ref.expectedCases &&
        pairs === ref.expectedPairs &&
        completed === ref.expectedCompleted &&
        paths === ref.expectedDistinctPaths &&
        gaps === ref.expectedMandatoryGaps &&
        alternatives === ref.expectedApprovedAlternatives &&
        median === ref.expectedMedianElapsedMin;

      officialResults.push({
        scenario: ref.scenario,
        filename: ref.filename,
        status: uploadRes.status,
        cases: cases.length,
        events: snapshot.dataset.events.length,
        pairs,
        completed,
        paths,
        missingMandatory: gaps,
        approvedAlternatives: alternatives,
        medianElapsedMin: median,
        passed,
      });
    }

    // Unseen workbook run
    const unseenBytes = await buildUnseenWorkbookFixture();
    const unseenRef = UNSEEN_WORKBOOK_EXPECTATION;

    const unseenFormData = new FormData();
    unseenFormData.append('scenario', unseenRef.scenario);
    unseenFormData.append('file', new Blob([Buffer.from(unseenBytes)]), 'unseen_archive.xlsx');

    const unseenRes = await postDatasets(new Request('http://localhost:3000/api/v1/datasets', {
      method: 'POST',
      body: unseenFormData,
    }));

    const unseenBody = await unseenRes.json();
    const unseenDatasetId = unseenBody.meta.datasetId;
    const unseenSnapshot = (await service.getDatasetSnapshot(unseenDatasetId))!;
    const unseenCases = unseenSnapshot.snapshot.cases;

    const unseenPassed =
      unseenRes.status === 201 &&
      unseenCases.length === unseenRef.expectedCases &&
      unseenSnapshot.dataset.events.length === unseenRef.expectedEvents;

    const unseenResult = {
      scenario: unseenRef.scenario,
      datasetName: unseenRef.datasetName,
      cases: unseenCases.length,
      events: unseenSnapshot.dataset.events.length,
      passed: unseenPassed,
    };

    const allPassed = officialResults.every((r) => r.passed) && unseenPassed;

    return {
      timestamp: new Date().toISOString(),
      officialResults,
      unseenResult,
      allPassed,
    };
  } finally {
    setDatabase(undefined);
    try {
      db.close();
    } catch {
      // closed
    }
    rmSync(tempDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && process.argv[1].endsWith('run-workbooks.ts')) {
  runWorkbooksAcceptance().then((summary) => {
    console.log(JSON.stringify(summary, null, 2));
    if (!summary.allPassed) {
      process.exit(1);
    }
  });
}
