# Local workbook overview

Generate an aggregate snapshot with Python 3 and `openpyxl`, then start the
loopback dev server with that file enabled. Keep the workbook and the generated
snapshot outside the repository.

```sh
python3 scripts/prepare-overview-demo.py /path/to/workbook.xlsx /tmp/processlens-overview-demo.json
PROCESSLENS_LOCAL_OVERVIEW=/tmp/processlens-overview-demo.json pnpm dev
```

Open `/preview/overview` for the demo. The route returns 404 without the
environment variable. The snapshot contains case counts, two-week opening
cohorts, and median queue waits by activity. Cycle time runs from case opening
to completed payment. Mandatory gaps count completed cases missing at least
one activity marked Mandatory on their authorized route. The snapshot excludes case, event, and employee records.
