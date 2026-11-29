import Link from 'next/link';
import styles from './Onboarding.module.css';
import actions from '../ActionControl.module.css';
import { SampleButton } from './SampleButton';

export function WorkbookGuide({ accountMode = false }: { accountMode?: boolean }) {
  return (
    <section className={styles.guide} aria-label="Workbook preparation guide">
      <h2>Need a workbook to start?</h2>
      <p>Use this format for your own data, or try the fictional teaching sample.</p>
      <div className={styles.actions}>
        <a className={actions.actionSecondary} href="/api/v1/examples/template" download>
          Download template
        </a>
        <SampleButton />
        <Link className={actions.actionSecondary} href="/demo">
          Start guided demo
        </Link>
        <a className={actions.actionSecondary} href="/api/v1/examples/sample" download>
          Download sample (.xlsx)
        </a>
      </div>
      <details>
        <summary>Required sheets and columns</summary>
        <div className={styles.tableScroll}>
          <table>
            <thead>
              <tr>
                <th scope="col">Sheet</th>
                <th scope="col">Columns</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Cases</th>
                <td>case_id, priority, complexity, opened_at, status, route_authorization, channel, site</td>
              </tr>
              <tr>
                <th scope="row">Event_Log</th>
                <td>
                  event_id, case_id, activity, lifecycle, timestamp, actor_id, department, system, step_instance
                </td>
              </tr>
              <tr>
                <th scope="row">SOP</th>
                <td>route, sequence, activity, control</td>
              </tr>
              <tr>
                <th scope="row">Policies</th>
                <td>rule, description</td>
              </tr>
              <tr>
                <th scope="row">Employees</th>
                <td>actor_id, department, role, site</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Use ISO timestamps with a timezone. Lifecycle values are Start and Complete. Each activity instance needs its
          own step_instance. Use the supported policies in the template. Formulas, macros and external links are
          rejected.
        </p>
      </details>
      <p className={styles.note}>{accountMode ? 'Private uploads follow your signed-in account across sessions.' : 'Uploads are private to this browser’s workspace. Keep its cookies to retain access.'}</p>
    </section>
  );
}
