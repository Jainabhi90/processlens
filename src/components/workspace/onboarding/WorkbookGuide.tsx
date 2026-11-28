import styles from './Onboarding.module.css';
import actions from '../ActionControl.module.css';
import { SampleButton } from './SampleButton';
export function WorkbookGuide() {
  return <section className={styles.guide} aria-label="Workbook preparation guide">
    <h2>Your first process, in a few steps</h2>
    <p>Explore the sample first, or use the template to bring your own data.</p>
    <div className={styles.actions}>
      <SampleButton /><a className={actions.actionSecondary} href="/api/v1/examples/template" download>Download workbook template</a>
      <a className={actions.actionSecondary} href="/api/v1/examples/sample" download>Download sample workbook</a>
    </div>
    <div className={styles.guideGrid}>
      <div><h3>Prepare your workbook</h3><p>Fill in the five required sheets. The template includes one fictional case you can replace.</p></div>
      <div><h3>Review data quality</h3><p>We check timestamps, event pairs, process rules, and source rows before analysis.</p></div>
      <div><h3>Investigate and improve</h3><p>Open the overview, inspect a delayed case, then test a change in the simulator.</p></div>
    </div>
    <details><summary>Required sheets and columns</summary><div className={styles.tableScroll}><table>
      <thead><tr><th scope="col">Sheet</th><th scope="col">Columns</th></tr></thead>
      <tbody>
        <tr><th scope="row">Cases</th><td>case_id, priority, complexity, opened_at, status, route_authorization, channel, site</td></tr>
        <tr><th scope="row">Event_Log</th><td>event_id, case_id, activity, lifecycle, timestamp, actor_id, department, system, step_instance</td></tr>
        <tr><th scope="row">SOP</th><td>route, sequence, activity, control</td></tr>
        <tr><th scope="row">Policies</th><td>rule, description</td></tr>
        <tr><th scope="row">Employees</th><td>actor_id, department, role, site</td></tr>
      </tbody></table></div>
      <p className={styles.note}>Use ISO timestamps with a timezone. Lifecycle values are Start and Complete. Each activity instance needs its own step_instance. Use the supported policies in the template. Formulas, macros and external links are rejected.</p>
    </details>
    <p className={styles.note}>Your uploads belong to this browser’s workspace. Clearing its cookies removes access. Download exports you need to keep.</p>
  </section>;
}
