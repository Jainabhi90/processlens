"""Prepare aggregate-only metrics from the Procure to Pay sample workbook."""

import json
import os
import sys
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from statistics import median, quantiles
from openpyxl import load_workbook

source_path, output_path = map(Path, sys.argv[1:])
if source_path.resolve() == output_path.resolve():
    raise ValueError("Use a separate path for the aggregate snapshot.")

workbook = load_workbook(source_path, read_only=True, data_only=True)


def records(sheet):
    rows = iter(workbook[sheet].values)
    fields = next(rows)
    return [dict(zip(fields, row)) for row in rows if any(value is not None for value in row)]

cases = records("Cases")
events = records("Event_Log")
sop = records("SOP")
workbook.close()

route_by_authorization = {"Standard": "Standard", "Approved": "Approved alternative"}
mandatory_by_route = defaultdict(set)
for row in sop:
    if row["control"] == "Mandatory":
        mandatory_by_route[row["route"]].add(row["activity"])
assert len({row["case_id"] for row in cases}) == len(cases)
steps = defaultdict(dict)
for event in events:
    key = (event["case_id"], event["step_instance"])
    instance = steps[key]
    assert event["lifecycle"] not in instance
    assert instance.setdefault("activity", event["activity"]) == event["activity"]
    instance[event["lifecycle"]] = datetime.fromisoformat(event["timestamp"])

by_case = defaultdict(list)
for (case, _), instance in steps.items():
    assert instance["Complete"] >= instance["Start"]
    by_case[case].append(instance)

waits = defaultdict(list)
durations = []
mandatory_gaps = []
prepared_cases = []
for row in cases:
    opened = datetime.fromisoformat(row["opened_at"])
    trace = sorted(by_case[row["case_id"]], key=lambda step: step["Start"])
    completed = row["status"] == "Completed"
    payment = [step["Complete"] for step in trace if step["activity"] == "Payment"]
    duration = (max(payment) - opened).total_seconds() / 60 if completed and payment else None
    if completed:
        route = route_by_authorization.get(row["route_authorization"])
        required = mandatory_by_route.get(route)
        completed_activities = {step["activity"] for step in trace}
        mandatory_gaps.append(bool(required - completed_activities) if required and trace else None)
    if duration is not None:
        durations.append(duration)
    prepared_cases.append((opened, completed, duration))
    previous_end = opened
    for step in trace:
        gap = (step["Start"] - previous_end).total_seconds() / 60
        if gap >= 0:
            waits[step["activity"]].append(gap)
        previous_end = max(previous_end, step["Complete"])

start = min(row[0] for row in prepared_cases).replace(day=1, hour=0, minute=0, second=0)
periods = []
while start <= max(row[0] for row in prepared_cases):
    end = start + timedelta(days=14)
    cohort = [row for row in prepared_cases if start <= row[0] < end]
    elapsed = [row[2] for row in cohort if row[2] is not None]
    finished = sum(row[1] for row in cohort)
    periods.append(dict(
        label=f"{start:%b} {start.day}",
        completedCases=finished,
        incompleteCases=len(cohort) - finished,
        medianMinutes=median(elapsed) if elapsed else None,
        upperQuartileMinutes=quantiles(elapsed, n=4, method="inclusive")[2] if len(elapsed) >= 4 else None,
    ))
    start = end
monthly = Counter((row[0].strftime("%Y-%m"), row[1]) for row in prepared_cases)
activity = [
    dict(label=datetime.strptime(month, "%Y-%m").strftime("%B"),
         opened=monthly[month, True] + monthly[month, False], completed=monthly[month, True])
    for month in sorted({key[0] for key in monthly}, reverse=True)
]
bottlenecks = sorted(
    (dict(activity=step, waitMin=median(values)) for step, values in waits.items() if len(values) >= 5),
    key=lambda item: (-item["waitMin"], item["activity"]),
)[:3]
assert sum(p["completedCases"] for p in periods) == len(durations)
assert sum(row["opened"] for row in activity) == len(cases)
snapshot = dict(
    totalCases=len(cases),
    completedCases=len(durations),
    incompleteCases=len(cases) - len(durations),
    medianElapsedMin=median(durations),
    mandatoryGaps=sum(mandatory_gaps) if mandatory_gaps and None not in mandatory_gaps else None,
    periods=periods,
    activity=activity,
    bottlenecks=bottlenecks,
)
os.umask(0o077)
with output_path.open("x", encoding="utf-8") as output:
    json.dump(snapshot, output, indent=2)
    output.write("\n")
