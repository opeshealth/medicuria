// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Activity, AlertTriangle, ClipboardList, RefreshCw, Save, UserPlus } from 'lucide-react';
import { expectNoWcagViolations, runWcagAudit } from './a11y-helper';

vi.mock('../../../apps/web/lib/facility-profile', () => ({
  useFacilityProfile: () => ({
    configured: true,
    timeZone: 'Africa/Douala',
    values: { defaultLanguage: 'en' },
  }),
}));

vi.mock('../../../apps/web/lib/hr/staff-directory', () => ({
  useStaffDirectory: () => ({ phase: 'ready', entries: [] }),
}));

vi.mock('../../../apps/web/components/notes/use-staff-names', () => ({
  useStaffNames: () => ({ state: 'ready', people: [] }),
}));

import {
  Badge,
  CheckField,
  ConfirmDialog,
  DashboardGrid,
  DistributionBar,
  FacilityDateTimeInput,
  Field,
  FormActions,
  FormError,
  FormSection,
  PaginationBar,
  Panel,
  PanelAction,
  PatientBanner,
  PriorityList,
  QuickActionStrip,
  RadialGauge,
  RefreshNotice,
  RequiredNote,
  SearchFilterBar,
  StatTile,
  StateMessage,
  StructuredInspector,
  TabList,
  TabPanel,
  TileList,
  TrendChart,
  WorklistTable,
} from '../../../apps/web/components/dashboards/kit';
import { PageProblem } from '../../../apps/web/components/app-shell/PageProblem';
import { RefusalState } from '../../../apps/web/components/app-shell/RefusalState';
import { GlobalSearchModal } from '../../../apps/web/components/app-shell/GlobalSearchModal';
import { KeyboardShortcutsModal } from '../../../apps/web/components/app-shell/KeyboardShortcutsModal';
import { LoginRolePicker } from '../../../apps/web/app/login/LoginRolePicker';
import { LOGIN_TEXT } from '../../../apps/web/app/login/login-text';
import { DRAWN_SIGN_IN_GROUPS } from '../../../apps/web/lib/demo-login.mjs';
import { PatientPicker, EncounterPicker } from '../../../apps/web/components/shared-pickers/pickers';
import { CheckIn } from '../../../apps/web/components/check-in/CheckIn';
import { PatientPortalEntry } from '../../../apps/web/components/patient-portal/PatientPortalEntry';

beforeAll(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ items: [] }),
    })),
  );
  if (typeof HTMLDialogElement !== 'undefined') {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open');
      };
    }
  }
});

afterEach(() => {
  cleanup();
});

function renderInDocument(ui: React.ReactNode, lang: 'en' | 'fr' = 'en') {
  document.documentElement.lang = lang;
  return render(<main>{ui}</main>);
}

describe('Core UI components — WCAG 2.1 AA compliance (axe-core)', () => {
  it('verifies axe-core runner detects deliberate accessibility failures', async () => {
    const { container } = render(
      <div>
        <button type="button" />
        <img src="/logo.png" />
      </div>,
    );
    const results = await runWcagAudit(container);
    const ruleIds = results.violations.map((v) => v.id);
    expect(ruleIds).toContain('button-name');
    expect(ruleIds).toContain('image-alt');
  });

  it('audits DashboardGrid, Panel, TileList, StatTile, Badge, PriorityList, and WorklistTable', async () => {
    interface QueueRow {
      id: string;
      patient: string;
      acuity: string;
      waitMinutes: number;
    }
    const rows: QueueRow[] = [
      { id: 'r1', patient: 'Amadou Diallo', acuity: 'P2 Emergent', waitMinutes: 12 },
      { id: 'r2', patient: 'Nadine Mballa', acuity: 'P3 Urgent', waitMinutes: 24 },
    ];

    const { container } = renderInDocument(
      <>
        <h1>Emergency Triage Board</h1>
        <DashboardGrid label="Triage overview">
          <Panel
            title="Live waiting room"
            description="Patients waiting for initial nursing assessment."
            icon={Activity}
            action={<PanelAction href="/workforce/triage" icon={RefreshCw}>Open triage</PanelAction>}
            span={12}
          >
            <TileList label="Queue summary">
              <StatTile
                label="Emergency waiting"
                value={3}
                badge="Urgent"
                tone="urgent"
                hint="Immediate review required"
                meter={{ now: 3, max: 12 }}
                href="/workforce/triage"
                linkLabel="View emergency queue"
              />
              <StatTile
                label="Occupied bays"
                value="9 / 12"
                badge="Normal"
                tone="good"
                meter={{ now: 9, max: 12 }}
              />
            </TileList>
            <WorklistTable
              caption="Patients awaiting assessment"
              clinical
              rowKey={(row) => row.id}
              rows={rows}
              columns={[
                { key: 'patient', label: 'Patient', render: (r) => r.patient },
                { key: 'acuity', label: 'Acuity', render: (r) => <Badge tone="warning">{r.acuity}</Badge> },
                { key: 'wait', label: 'Wait (min)', numeric: true, render: (r) => r.waitMinutes },
              ]}
            />
          </Panel>
          <Panel title="Urgent follow-ups" span={6}>
            <PriorityList
              label="Next clinical actions"
              items={[
                {
                  key: 'a1',
                  title: 'Review elevated NEWS2 score',
                  meta: 'Bay 4 · 5 min ago',
                  tone: 'urgent',
                  badge: 'Critical',
                  href: '/workforce/clinical',
                  actionLabel: 'Open chart',
                  icon: AlertTriangle,
                },
              ]}
            />
          </Panel>
          <Panel title="Service messages" span={6}>
            <StateMessage kind="loading" title="Syncing" message="Fetching latest vitals..." />
            <StateMessage kind="empty" title="Clear" message="No pending alerts." />
            <StateMessage kind="error" title="Save failed" message="Retry saving triage notes." />
          </Panel>
        </DashboardGrid>
      </>,
    );

    await expectNoWcagViolations(container);
  });

  it('audits FormSection, RequiredNote, Field, CheckField, FormError, and FormActions in EN & FR', async () => {
    for (const lang of ['en', 'fr'] as const) {
      const { container } = renderInDocument(
        <>
          <h1>{lang === 'fr' ? 'Inscription patient' : 'Patient Registration'}</h1>
          <form className="form-stack" noValidate>
            <RequiredNote lang={lang} />
            <FormSection legend={lang === 'fr' ? 'Identité' : 'Identity'} columns={2}>
              <Field
                label={lang === 'fr' ? 'Nom complet' : 'Full legal name'}
                lang={lang}
                required
                hint={lang === 'fr' ? 'Tel qu’inscrit sur la pièce d’identité' : 'As written on national ID'}
                error={lang === 'fr' ? 'Le nom est requis' : 'Legal name is required'}
              >
                <input type="text" value="" onChange={() => {}} />
              </Field>
              <Field label={lang === 'fr' ? 'Sexe administratif' : 'Administrative sex'} lang={lang}>
                <select value="female" onChange={() => {}}>
                  <option value="female">{lang === 'fr' ? 'Féminin' : 'Female'}</option>
                  <option value="male">{lang === 'fr' ? 'Masculin' : 'Male'}</option>
                </select>
              </Field>
            </FormSection>
            <CheckField
              label={lang === 'fr' ? 'Vérification des doublons effectuée' : 'Duplicate search completed'}
              lang={lang}
              checked={false}
              required
              onChange={() => {}}
              error={lang === 'fr' ? 'Veuillez confirmer' : 'Please confirm'}
            />
            <FormError message={lang === 'fr' ? 'Erreur de validation.' : 'Validation failed.'} />
            <FormActions
              primary={lang === 'fr' ? 'Enregistrer' : 'Register patient'}
              icon={<Save size={16} aria-hidden="true" />}
              secondary={
                <button type="button" className="button-secondary">
                  {lang === 'fr' ? 'Annuler' : 'Cancel'}
                </button>
              }
            />
          </form>
        </>,
        lang,
      );

      await expectNoWcagViolations(container);
      cleanup();
    }
  });

  it('audits PatientBanner, TabList + TabPanel, and ConfirmDialog', async () => {
    const { container } = renderInDocument(
      <>
        <h1>Active Patient Chart</h1>
        <PatientBanner
          name="Amadou Diallo"
          identifier="A0000001"
          demographics="38y · Male"
          location="Medical Ward A · Bed 4"
          allergy={{ status: 'present', summary: 'Penicillin (anaphylaxis)' }}
          action={<button type="button">Switch patient</button>}
        />
        <TabList
          idPrefix="chart"
          label="Chart sections"
          active="vitals"
          onChange={() => {}}
          tabs={[
            { key: 'vitals', label: 'Vital signs', count: 4 },
            { key: 'alerts', label: 'Alerts', count: 1, urgent: true },
          ]}
        />
        <TabPanel idPrefix="chart" tabKey="vitals" active>
          <h2>Latest Vital Signs</h2>
          <p>Temperature 37.2 C, SpO2 98%.</p>
        </TabPanel>
        <TabPanel idPrefix="chart" tabKey="alerts" active={false}>
          <p>Hidden panel</p>
        </TabPanel>
        <ConfirmDialog
          open
          title="Discard unsaved assessment?"
          message="You have unsaved triage observations."
          tone="danger"
          onConfirm={() => {}}
          onCancel={() => {}}
        />
      </>,
    );

    await expectNoWcagViolations(container);
  });

  it('audits Visuals (RadialGauge, TrendChart, DistributionBar, QuickActionStrip)', async () => {
    const { container } = renderInDocument(
      <>
        <h1>Hospital Capacity Overview</h1>
        <QuickActionStrip
          label="Common bedside actions"
          actions={[
            { key: 'reg', label: 'Register patient', href: '/workforce/patients/patient-search', icon: UserPlus },
            { key: 'orders', label: 'Review orders', href: '/workforce/orders', icon: ClipboardList },
          ]}
        />
        <RadialGauge label="Bed occupancy" value={75} caption="18 of 24 beds occupied" tone="warning" />
        <TrendChart
          label="Admissions over last 3 days"
          unit="admissions"
          notEnough="Not enough readings yet"
          points={[
            { label: 'Mon', value: 12 },
            { label: 'Tue', value: 18 },
            { label: 'Wed', value: 15 },
          ]}
        />
        <DistributionBar
          label="Bed status breakdown"
          empty="No beds configured"
          segments={[
            { key: 'occ', label: 'Occupied', value: 18, tone: 'warning' },
            { key: 'free', label: 'Available', value: 6, tone: 'good' },
          ]}
        />
      </>,
    );

    await expectNoWcagViolations(container);
  });

  it('audits SafetyControls (FacilityDateTimeInput, SearchFilterBar, PaginationBar, RefreshNotice, StructuredInspector)', async () => {
    const { container } = renderInDocument(
      <>
        <h1>Clinical Worklist Controls</h1>
        <FacilityDateTimeInput
          label="Observation recorded at"
          value="2026-12-07T09:30"
          onChange={() => {}}
          required
        />
        <SearchFilterBar
          query="Amadou"
          onQueryChange={() => {}}
          filterLabel="Filter by department"
          filterValue="ALL"
          onFilterChange={() => {}}
          filterOptions={[
            { value: 'ALL', label: 'All departments' },
            { value: 'ED', label: 'Emergency' },
          ]}
          totalCount={25}
          filteredCount={2}
        />
        <RefreshNotice visible onRefresh={() => {}} onDismiss={() => {}} />
        <StructuredInspector
          title="Visit metadata"
          allowTechnicalToggle
          data={{
            encounterId: 'e0000001',
            acuity: 'P2',
            observations: [
              { code: '8310-5', value: 38.4, unit: 'C' },
              { code: '2708-6', value: 97, unit: '%' },
            ],
          }}
        />
        <PaginationBar page={2} pageSize={10} total={35} onPageChange={() => {}} />
      </>,
    );

    await expectNoWcagViolations(container);
  });

  it('audits app-shell PageProblem, RefusalState, GlobalSearchModal, KeyboardShortcutsModal, and LoginRolePicker', async () => {
    const { container } = renderInDocument(
      <>
        <PageProblem kind="error" home="/" reset={() => {}} />
        <RefusalState kind="signin" />
        <GlobalSearchModal
          open
          onClose={() => {}}
          canSearchPatients={false}
          patientSearchHref="/workforce/patients/patient-search"
          lang="en"
          screens={[
            {
              id: 'M01-S01',
              label: 'Patient search',
              moduleLabel: 'Patient registry',
              route: '/workforce/patients/patient-search',
            },
            {
              id: 'M03-S01',
              label: 'Triage queue',
              moduleLabel: 'Emergency & triage',
              route: '/workforce/triage',
            },
          ]}
        />
        <KeyboardShortcutsModal open onClose={() => {}} lang="en" />
        <LoginRolePicker
          locale="en"
          available
          groups={DRAWN_SIGN_IN_GROUPS.map(({ drawing, en, fr, roles }) => ({ drawing, en, fr, roles: roles.map(({ id, en, fr }) => ({ id, en, fr })) }))}
          labels={{ search: LOGIN_TEXT.en.demoSearch, hint: LOGIN_TEXT.en.demoHint, none: LOGIN_TEXT.en.demoNone, one: LOGIN_TEXT.en.demoOne, many: LOGIN_TEXT.en.demoMany }}
        />
      </>,
    );

    await expectNoWcagViolations(container);
  });

  it('audits PatientPicker, EncounterPicker, CheckIn, and PatientPortalEntry', async () => {
    const { container } = renderInDocument(
      <>
        <h1>Patient Intake &amp; Portal Entry</h1>
        <PatientPicker id="audit-patient" value="" onChange={() => {}} lang="en" />
        <EncounterPicker id="audit-encounter" patient="" value="" onChange={() => {}} lang="en" />
        <CheckIn lang="en" token={null} patientSession={false} />
      </>,
    );

    await expectNoWcagViolations(container);
    cleanup();

    document.documentElement.lang = 'en';
    const portal = render(<PatientPortalEntry locale="en" present={false} configured />);
    await expectNoWcagViolations(portal.container);
  });
});
