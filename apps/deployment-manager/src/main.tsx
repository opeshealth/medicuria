/** Page of the deployment manager: overview, installation, servers, database, backups and updates. */
import React, {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {Activity, ArrowLeft, ArrowRight, Bell, Check, ClipboardCheck, Database, Download, FileText, HardDrive, KeyRound, Layers, LockKeyhole, Menu, Network, RefreshCw, Search, Server, Settings, ShieldCheck, TriangleAlert, Wrench, X} from "lucide-react";
import {api, ApiError} from "./api";
import {WizardFields} from "./WizardFields";
import {configuredNodes} from "./configuration";
import {operationState, translate} from "./i18n";
import type {TranslationKey} from "./i18n";
import {containsInlineSecret, exampleDeployment, findConfigurationMatches, isActiveOperationState, navigation, operationLogsPayload, parseConfiguration, sectionFacts, sectionPayload, summarizeValidationResult, visiblePayload, wizardSteps} from "./model";
import type {DeploymentDraft, JsonRecord, Language, ManagerStatus, Operation, Section} from "./model";

const icons = {overview: Activity, installation: Wrench, infrastructure: Layers, nodes: Server, services: Layers, database: Database, replication: RefreshCw, ha: ShieldCheck, storage: HardDrive, backups: Download, recovery: RefreshCw, network: Network, security: ShieldCheck, certificates: FileText, identity: LockKeyhole, keys: KeyRound, updates: Download, audit: FileText, alerts: Bell, acceptance: ClipboardCheck, diagnostics: Wrench, settings: Settings};
const terminalStates = new Set(["COMPLETED", "CANCELLED"]);

const LANGUAGE_KEY = "medicuria.deployment-manager.language";
/** Last choice on this computer, else the language the server put on the page, else the browser's language. */
function initialLanguage(): Language {
  try {const saved = window.localStorage.getItem(LANGUAGE_KEY); if (saved === "en" || saved === "fr") return saved;} catch {/* storage unavailable */}
  if (document.documentElement.lang === "fr") return "fr";
  return (navigator.language || "").toLowerCase().startsWith("fr") ? "fr" : "en";
}

function App() {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [section, setSection] = useState<Section>("overview");
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [status, setStatus] = useState<ManagerStatus | null>(null);
  const [inventory, setInventory] = useState<JsonRecord | null>(null);
  const [inventoryBusy, setInventoryBusy] = useState(false);
  const [discovery, setDiscovery] = useState<JsonRecord | null>(null);
  const [discoveryBusy, setDiscoveryBusy] = useState(false);
  const [checks, setChecks] = useState<unknown>(null);
  const [validationError, setValidationError] = useState("");
  const [preflightBusy, setPreflightBusy] = useState(false);
  const [cluster, setCluster] = useState<JsonRecord | null>(null);
  const [clusterOperationId, setClusterOperationId] = useState("");
  const [clusterBusy, setClusterBusy] = useState(false);
  const [clusterError, setClusterError] = useState("");
  const [databaseObservation, setDatabaseObservation] = useState<JsonRecord | null>(null);
  const [databaseBusy, setDatabaseBusy] = useState(false);
  const [databaseError, setDatabaseError] = useState("");
  const [operations, setOperations] = useState<Operation[]>([]);
  const [selectedOperation, setSelectedOperation] = useState<Operation | null>(null);
  const [authenticated, setAuthenticated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<TranslationKey | null>(null);
  const [token, setToken] = useState("");
  const [sourceTime, setSourceTime] = useState("");
  const [configuration, setConfiguration] = useState(JSON.stringify(exampleDeployment, null, 2));
  const [plannedConfiguration, setPlannedConfiguration] = useState("");
  const [savedDraftConfiguration, setSavedDraftConfiguration] = useState(JSON.stringify(exampleDeployment, null, 2));
  const [draftVersion, setDraftVersion] = useState(0);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [step, setStep] = useState(0);
  const [filter, setFilter] = useState("");
  const [opsFilter, setOpsFilter] = useState("");
  const [configSearch, setConfigSearch] = useState("");
  const [configMatchIndex, setConfigMatchIndex] = useState(0);
  const [confirmation, setConfirmation] = useState("");
  const [approval, setApproval] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const reloadDialog = useRef<HTMLDialogElement>(null);
  const cancelDialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const configTextarea = useRef<HTMLTextAreaElement>(null);
  const inventoryRequest = useRef(0);
  const inventoryActive = useRef(false);
  const csrf = status?.csrfToken || "";
  const t = (key: TranslationKey) => translate(language, key);
  const dirty = configuration !== plannedConfiguration;
  const unsavedDraft = configuration !== savedDraftConfiguration;

  useEffect(() => {
    document.documentElement.lang = language;
    // The choice is remembered on this computer and told to the page server, so the next page starts in it (audit I18N-06, I18N-09).
    try {window.localStorage.setItem(LANGUAGE_KEY, language);} catch {/* private mode: the choice is simply not remembered */}
    document.cookie = "dm_lang=" + language + "; Path=/; SameSite=Strict; Max-Age=31536000";
  }, [language]);
  useEffect(() => {
    function guard(event: BeforeUnloadEvent) {
      if (unsavedDraft && authenticated) {event.preventDefault(); event.returnValue = "";}
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [unsavedDraft, authenticated]);
  useEffect(() => {void refresh();}, []);

  function clearSensitiveState() {
    setAuthenticated(false);
    setStatus(null);
    setInventory(null);
    inventoryRequest.current++;
    inventoryActive.current=false;
    setInventoryBusy(false);
    setDiscovery(null);
    setDiscoveryBusy(false);
    setChecks(null);
    setValidationError("");
    setPreflightBusy(false);
    setCluster(null);setClusterOperationId("");setClusterError("");
    setDatabaseObservation(null);setDatabaseError("");
    setOperations([]);
    setSelectedOperation(null);
    setConfirmation("");
    setApproval("");
    setDraftLoaded(false);
    dialog.current?.close();
    reloadDialog.current?.close();
    cancelDialog.current?.close();
  }

  function handleError(cause: unknown, mutation = false) {
    if (cause instanceof ApiError && cause.status === 401) {
      clearSensitiveState();
      setError(t("sessionExpired"));
    } else if (cause instanceof ApiError) {
      setError(cause.message);
    } else {
      setError(t(mutation ? "outcomeUnknown" : "offline"));
    }
  }

  async function refresh() {
    setBusy(true); setError("");
    try {
      const current = await api<ManagerStatus>("/api/status", "");
      setStatus(current); setAuthenticated(true);
      if (!inventoryActive.current) {
        inventoryActive.current=true;
        setInventoryBusy(true);
        const generation=++inventoryRequest.current;
        void api<JsonRecord>("/api/inventory", current.csrfToken || "", undefined, AbortSignal.timeout(120000)).then(value => {
          if (generation===inventoryRequest.current) setInventory(value);
        }).catch(cause => {
          if (generation!==inventoryRequest.current) return;
          setInventory(null);
          if (cause instanceof ApiError && cause.status===401) handleError(cause);
          else setError(t("inventoryUnavailable"));
        }).finally(() => {
          if (generation===inventoryRequest.current) {inventoryActive.current=false;setInventoryBusy(false);}
        });
      }
      const results = await Promise.allSettled([
        api<Operation[] | {operations: Operation[]}>("/api/operations", current.csrfToken || ""),
        api<DeploymentDraft>("/api/draft", current.csrfToken || "")
      ]);
      if (results[0].status === "fulfilled") {
        const value = results[0].value;
        const nextOperations = Array.isArray(value) ? value : value?.operations || [];
        setOperations(nextOperations);
        setSelectedOperation(previous => previous ? nextOperations.find(item => item.id === previous.id) || previous : null);
      } else if (results[0].reason instanceof ApiError && results[0].reason.status === 401) throw results[0].reason;
      else setOperations(current.operations || []);
      if (results[1].status === "fulfilled") {
        const saved = results[1].value;
        if (!draftLoaded || !unsavedDraft) {
          const source = saved.configuration || JSON.stringify(exampleDeployment, null, 2);
          setConfiguration(source); setSavedDraftConfiguration(source); setDraftVersion(saved.version); setDraftLoaded(true);
        } else if (saved.version !== draftVersion) setNotice("draftConflict");
      } else if (results[1].reason instanceof ApiError && results[1].reason.status === 401) throw results[1].reason;
      else setNotice("draftUnavailable");
      setSourceTime(new Date().toISOString());
    } catch (cause) {handleError(cause);} finally {setBusy(false);}
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await api("/api/session", "", {token});
      setToken("");
      await refresh();
    } catch (cause) {handleError(cause);} finally {setBusy(false);}
  }

  function readConfig() {
    let config: JsonRecord;
    try {config = parseConfiguration(configuration);} catch {throw new Error(t("invalidConfig"));}
    if (containsInlineSecret(config)) throw new Error(t("inlineSecret"));
    return config;
  }

  async function validate() {
    let config: JsonRecord;
    try {config = readConfig();} catch (cause) {
      const message = (cause as Error).message;
      setError(message);
      setValidationError(message);
      return;
    }
    setBusy(true); setPreflightBusy(true); setError(""); setValidationError(""); setNotice(null);
    try {
      setChecks(await api("/api/preflight", csrf, config));
    } catch (cause) {
      handleError(cause);
      if (!(cause instanceof ApiError && cause.status === 401)) {
        setValidationError(cause instanceof ApiError ? cause.message : t("offline"));
      }
    } finally {setPreflightBusy(false); setBusy(false);}
  }

  async function discover() {
    setBusy(true); setDiscoveryBusy(true); setError("");
    try {setDiscovery(await api<JsonRecord>("/api/discovery", csrf));} catch (cause) {handleError(cause);} finally {setDiscoveryBusy(false); setBusy(false);}
  }

  async function inspectCluster() {
    const operationId=clusterOperationId || selectedOperation?.id;
    if(!operationId) return;
    setClusterBusy(true);setClusterError("");setCluster(null);
    try {
      setCluster(await api<JsonRecord>(`/api/cluster?operationId=${encodeURIComponent(operationId)}`,csrf,undefined,AbortSignal.timeout(45000)));
    } catch(cause) {
      if(cause instanceof ApiError && cause.status===401) handleError(cause);
      else setClusterError(cause instanceof ApiError ? cause.message : t("clusterUnavailable"));
    } finally {setClusterBusy(false);}
  }

  async function inspectDatabase(view: "status" | "verify" | "replication") {
    setDatabaseBusy(true);setDatabaseError("");setDatabaseObservation(null);
    try {
      setDatabaseObservation(await api<JsonRecord>(`/api/database?view=${view}`,csrf,undefined,AbortSignal.timeout(45000)));
    } catch(cause) {
      if(cause instanceof ApiError&&cause.status===401) handleError(cause);
      else setDatabaseError(cause instanceof ApiError?cause.message:t("databaseObservationUnavailable"));
    } finally {setDatabaseBusy(false);}
  }

  async function savePlan() {
    let config: JsonRecord;
    try {config = readConfig();} catch (cause) {setError((cause as Error).message); return;}
    const form=document.getElementById("wizard-fields") as HTMLFormElement | null;
    if(form&&!form.reportValidity()) return;
    setBusy(true); setError(""); setNotice(null);
    try {
      const operation = await api<Operation>("/api/plan", csrf, config);
      setSelectedOperation(operation);
      setOperations(previous => [operation, ...previous.filter(item => item.id !== operation.id)]);
      setPlannedConfiguration(configuration);
      setNotice("configurationSaved");
    } catch (cause) {handleError(cause, true);} finally {setBusy(false);}
  }

  async function saveDraft() {
    try {readConfig();} catch (cause) {setError((cause as Error).message); return;}
    setBusy(true); setError(""); setNotice(null);
    try {
      const saved = await api<DeploymentDraft>("/api/draft", csrf, {version:draftVersion, configuration}, undefined, "PUT");
      setDraftVersion(saved.version); setSavedDraftConfiguration(saved.configuration); setDraftLoaded(true); setNotice("draftSaved");
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setNotice("draftConflict");
      else handleError(cause, true);
    } finally {setBusy(false);}
  }

  async function executeReloadDraft() {
    reloadDialog.current?.close();
    setBusy(true); setError(""); setNotice(null);
    try {
      const saved = await api<DeploymentDraft>("/api/draft", csrf);
      const source = saved.configuration || JSON.stringify(exampleDeployment, null, 2);
      setDraftVersion(saved.version); setConfiguration(source); setSavedDraftConfiguration(source); setDraftLoaded(true);
    } catch (cause) {handleError(cause);} finally {setBusy(false);}
  }

  function reloadDraft() {
    if (unsavedDraft) {reloadDialog.current?.showModal(); return;}
    void executeReloadDraft();
  }

  async function changeOperation(action: "execute" | "cancel") {
    if (!selectedOperation) return;
    setBusy(true); setError(""); setNotice(null);
    try {
      const response = await api<Operation | {status: string; operationId: string}>(`/api/${action}`, csrf, {operationId: selectedOperation.id, ...(action === "execute" && approval ? {approval} : {})});
      if ("id" in response && typeof response.id === "string") {
        const operation = response as Operation;
        setSelectedOperation(operation);
        setOperations(previous => [operation, ...previous.filter(item => item.id !== operation.id)]);
        setNotice("confirmed");
      } else {
        setNotice("cancellationRequested");
        await refresh();
      }
      dialog.current?.close(); cancelDialog.current?.close(); setConfirmation(""); setApproval("");
    } catch (cause) {dialog.current?.close(); cancelDialog.current?.close(); handleError(cause, true);} finally {setBusy(false);}
  }

  function navigate(next: Section) {
    setSection(next); setNavigationOpen(false); setFilter("");
    if(next!==section){setDatabaseObservation(null);setDatabaseError("");}
    window.setTimeout(() => heading.current?.focus(), 0);
  }

  function downloadHandover() {
    const handover = visiblePayload({generatedAt: new Date().toISOString(), reportedAt: sourceTime, status, inventory, discovery, checks, operations, cluster, databaseObservation});
    const url = URL.createObjectURL(new Blob([JSON.stringify(handover, null, 2)], {type: "application/json"}));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "medicuria-deployment-handover.json"; anchor.click(); URL.revokeObjectURL(url);
  }

  function downloadOperationLogs() {
    if (!selectedOperation) return;
    const logsPayload = operationLogsPayload(selectedOperation);
    const safeId = selectedOperation.id.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "operation";
    const url = URL.createObjectURL(new Blob([JSON.stringify(logsPayload, null, 2)], {type: "application/json"}));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `medicuria-operation-${safeId}-logs.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function displayedError(message: string) {
    if (message === "host_changes_not_authorized" || message === "host changes require explicit administrator startup authorization") return t("hostChangesDenied");
    return message;
  }

  function nextWizardStep() {
    const form=document.getElementById("wizard-fields") as HTMLFormElement | null;
    if (form && !form.reportValidity()) return;
    if (wizardSteps[step] === "nodes") {
      try {
        const nodes=configuredNodes(parseConfiguration(configuration));
        if (!nodes.length || nodes.some(node => !Array.isArray(node.roles) || !node.roles.length)) {
          setError(t("nodeRolesRequired"));
          return;
        }
      } catch {setError(t("invalidConfig")); return;}
    }
    setError("");
    setStep(previous => previous + 1);
  }

  const sectionData = sectionPayload(section, {...status,...cluster}, inventory, discovery);
  const filteredData = filter && sectionData ? filterPayload(sectionData, filter) : sectionData;
  const executionPermitted = Boolean(selectedOperation && !terminalStates.has(selectedOperation.state) && !dirty && !status?.commissioned);
  const showOperation = (operation: Operation) => {
    setSelectedOperation(operation); setSection("installation"); setStep(15);
    const saved = operation.config;
    if (saved && typeof saved === "object") {
      const source = JSON.stringify(saved, null, 2);
      setConfiguration(source); setPlannedConfiguration(source);
    } else {
      setPlannedConfiguration(configuration);
    }
  };

  function operationDetails() {
    if (!selectedOperation) return <p className="empty-inline">{t("noPlan")}</p>;
    const normalizedState = selectedOperation.state.toUpperCase();
    const activeProgress = isActiveOperationState(selectedOperation.state);
    return <section className="panel" aria-labelledby="operation-details">
      <h3 id="operation-details">{t("details")}</h3>
      <dl className="summary-list">
        <dt>{t("operation")}</dt>
        <dd><code>{selectedOperation.id}</code></dd>
        <dt>{t("state")}</dt>
        <dd>
          <div className="state-display">
            <span className="status" data-state={normalizedState}>{operationState(language, selectedOperation.state)}</span>
            {activeProgress && (
              <div
                className="state-progress"
                role="progressbar"
                aria-label={t("operationInProgress")}
                aria-valuetext={operationState(language, selectedOperation.state)}
                data-state={normalizedState}
              >
                <div className="state-progress-bar"/>
              </div>
            )}
          </div>
        </dd>
      </dl>
      {selectedOperation.error && <div className="alert error"><TriangleAlert aria-hidden="true"/><p>{selectedOperation.error}</p></div>}
      {selectedOperation.steps?.length ? <ol className="checkpoints">{selectedOperation.steps.map(checkpoint => <li key={checkpoint.id}><code>{checkpoint.id}</code><span>{checkpoint.action}</span><span className="status">{checkpoint.state ? operationState(language, checkpoint.state) : t("unknown")}</span>{checkpoint.error && <span>{checkpoint.error}</span>}</li>)}</ol> : null}
      <DataView value={visiblePayload(selectedOperation)} loading={busy} label={t("operationPayload")} language={language} rawLabel={t("rawJson")}/>
      <div className="toolbar form-actions">
        <button className="primary" disabled={busy || !executionPermitted} onClick={() => {setConfirmation(""); setApproval(""); dialog.current?.showModal();}}><Check size={20} aria-hidden="true"/>{t(selectedOperation.state === "FAILED" || selectedOperation.state === "PAUSED" ? "resume" : "execute")}</button>
        <button disabled={busy || terminalStates.has(selectedOperation.state)} onClick={() => cancelDialog.current?.showModal()}><X size={20} aria-hidden="true"/>{t("cancel")}</button>
        <button type="button" disabled={busy} onClick={downloadOperationLogs}><Download size={20} aria-hidden="true"/>{t("downloadLogs")}</button>
      </div>
      {dirty && <p className="muted">{t("draftChanged")}</p>}
      <p className="muted">{t("executionHelp")}</p>
    </section>;
  }

  const configMatches = findConfigurationMatches(configuration, configSearch);
  const activeMatchIndex = configMatches.length ? Math.min(configMatchIndex, configMatches.length - 1) : 0;

  function focusConfigMatch(index: number) {
    if (!configMatches.length) return;
    const bounded = ((index % configMatches.length) + configMatches.length) % configMatches.length;
    setConfigMatchIndex(bounded);
    const match = configMatches[bounded];
    const textarea = configTextarea.current;
    if (!textarea || !match) return;
    textarea.focus();
    textarea.setSelectionRange(match.index, match.index + match.length);
    const lineHeight = parseFloat(window.getComputedStyle(textarea).lineHeight || "22") || 22;
    textarea.scrollTop = Math.max(0, (match.line - 3) * lineHeight);
  }

  function validationBanner() {
    if (preflightBusy) return null;
    if (validationError) {
      return (
        <div className="validation-banner" data-outcome="fail" role="status" aria-live="polite">
          <TriangleAlert size={20} aria-hidden="true"/>
          <div className="validation-banner-body">
            <div className="validation-banner-header">
              <span className="validation-badge">{t("validationFailed")}</span>
            </div>
            <p style={{margin:0}}>{displayedError(validationError)}</p>
          </div>
        </div>
      );
    }
    const summary = summarizeValidationResult(checks);
    if (!summary) return null;
    const labelKey: TranslationKey = summary.outcome === "pass" ? "validationPassed" : summary.outcome === "warn" ? "validationWarning" : "validationFailed";
    return (
      <div className="validation-banner" data-outcome={summary.outcome} role="status" aria-live="polite">
        {summary.outcome === "pass" ? <Check size={20} aria-hidden="true"/> : <TriangleAlert size={20} aria-hidden="true"/>}
        <div className="validation-banner-body">
          <div className="validation-banner-header">
            <span className="validation-badge">{t(labelKey)}</span>
            {summary.total > 0 && (
              <span className="validation-counts">
                {summary.passed} {t("validationPassedCount")} · {summary.warnings} {t("validationWarningCount")} · {summary.failed} {t("validationFailedCount")}
              </span>
            )}
          </div>
          {summary.messages.length > 0 && (
            <ul className="validation-messages">
              {summary.messages.map((message, idx) => <li key={idx}>{message}</li>)}
            </ul>
          )}
        </div>
      </div>
    );
  }

  function wizardContent() {
    const current = wizardSteps[step];
    const editable = step >= 3 && step <= 13;
    const showsOperationDetails = Boolean(selectedOperation && (current === "execute" || current === "summary"));
    return <>
      <div className="toolbar">
        <button disabled={busy} onClick={() => void saveDraft()}>{t("saveDraft")}</button>
        <button disabled={busy} onClick={() => reloadDraft()}>{t("reloadDraft")}</button>
        {!showsOperationDetails && <button type="button" disabled={busy || !selectedOperation} onClick={downloadOperationLogs}><Download size={20} aria-hidden="true"/>{t("downloadLogs")}</button>}
      </div>
      <p className="muted">{t("draftVersion")} {draftLoaded ? draftVersion : t("unknown")}{unsavedDraft ? ` · ${t("draftUnsaved")}` : ""}</p>
      <div className="step-heading"><h2>{t(current)}</h2><span className="status">{step + 1} / {wizardSteps.length}</span></div>
      <p className="muted">{t(editable ? "structuredConfigurationHelp" : current === "welcome" ? "welcomeHelp" : current === "discovery" ? "discoveryHelp" : current === "review" ? "reviewHelp" : current === "execute" ? "executionHelp" : current === "synthetic" ? "syntheticHelp" : current === "summary" ? "handoverHelp" : "productionHelp")}</p>
      {current === "discovery" && <><button disabled={busy} onClick={() => void discover()}><Search aria-hidden="true" size={20}/>{t("discover")}</button>{(discovery || discoveryBusy) && <div className="panel"><DataView value={discovery} loading={discoveryBusy} label={t("discovery")} language={language} rawLabel={t("rawJson")}/></div>}</>}
      {current === "preflight" && <><button disabled={busy} onClick={() => void validate()}>{t("validate")}</button>{validationBanner()}<div className="panel">{checks || preflightBusy ? <DataView value={checks} loading={preflightBusy} skeletonVariant="table" label={t("checks")} language={language} rawLabel={t("rawJson")}/> : <p>{t("noChecks")}</p>}</div></>}
      {(editable || current === "review") && (() => {
        let config: JsonRecord | null=null;
        try {config=parseConfiguration(configuration);} catch {}
        return <>
          {config ? <WizardFields stage={current} config={config} language={language} disabled={busy} inventory={inventory} onChange={next => {setConfiguration(JSON.stringify(next,null,2));setNotice(null);}}/> : <p className="field-error">{t("invalidConfig")}</p>}
          <details className="advanced-configuration" open={config ? undefined : true}>
            <summary>{t("advancedConfiguration")}</summary>
            <div className="field form-actions">
              <div className="config-search">
                <label htmlFor="deployment-json-search">{t("configSearchLabel")}</label>
                <div className="config-search-bar">
                  <div className="config-search-input-wrap">
                    <Search size={18} aria-hidden="true"/>
                    <input
                      id="deployment-json-search"
                      type="search"
                      value={configSearch}
                      placeholder={t("configSearchPlaceholder")}
                      onChange={event => {setConfigSearch(event.target.value); setConfigMatchIndex(0);}}
                      onKeyDown={event => {
                        if (event.key === "Enter" && configMatches.length) {
                          event.preventDefault();
                          focusConfigMatch(event.shiftKey ? activeMatchIndex - 1 : activeMatchIndex + 1);
                        }
                      }}
                    />
                  </div>
                  {configSearch.trim() !== "" && (
                    <>
                      <span className="config-search-meta" role="status" aria-live="polite">
                        {configMatches.length > 0 ? `${activeMatchIndex + 1} / ${configMatches.length} ${t("configSearchMatches")}` : t("configSearchNoMatches")}
                      </span>
                      <button type="button" disabled={!configMatches.length} onClick={() => focusConfigMatch(activeMatchIndex - 1)} aria-label={t("configSearchPrev")}><ArrowLeft size={18} aria-hidden="true"/></button>
                      <button type="button" disabled={!configMatches.length} onClick={() => focusConfigMatch(activeMatchIndex + 1)} aria-label={t("configSearchNext")}><ArrowRight size={18} aria-hidden="true"/></button>
                      <button type="button" onClick={() => {setConfigSearch(""); setConfigMatchIndex(0);}} aria-label={t("configSearchClear")}><X size={18} aria-hidden="true"/></button>
                    </>
                  )}
                </div>
                {configSearch.trim() !== "" && configMatches.length > 0 && (
                  <ul className="config-matches" aria-label={t("configSearchLabel")}>
                    {configMatches.map((match, idx) => (
                      <li key={`${match.index}-${idx}`}>
                        <button
                          type="button"
                          className="config-match-btn"
                          aria-current={idx === activeMatchIndex ? "true" : undefined}
                          onClick={() => focusConfigMatch(idx)}
                        >
                          <span className="config-match-line">{t("configSearchLine")} {match.line}</span>
                          <span className="config-match-preview">{match.preview}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <label htmlFor="deployment-json">{t("json")}</label>
              <textarea ref={configTextarea} id="deployment-json" disabled={busy} spellCheck={false} maxLength={1048576} value={configuration} onChange={event => {setConfiguration(event.target.value);setNotice(null);}} aria-describedby="config-help"/>
              <small id="config-help">{t("configHelp")}</small>
            </div>
          </details>
        </>;
      })()}
      {current === "review" && <>
        <div className="toolbar form-actions"><button disabled={busy} onClick={() => void validate()}>{t("validate")}</button><button className="primary" disabled={busy} onClick={() => void savePlan()}>{t("plan")}</button></div>
        {validationBanner()}
      </>}
      {current === "execute" && operationDetails()}
      {current === "health" && <><button disabled={busy} onClick={() => void refresh()}>{t("refresh")}</button><div className="panel"><DataView value={status?.health || status?.checks || null} loading={busy} label={t("health")} empty={t("noData")} language={language} rawLabel={t("rawJson")}/></div></>}
      {current === "synthetic" && <div className="panel"><DataView value={status?.syntheticVerification || status?.workflowEvidence || null} loading={busy} label={t("synthetic")} empty={t("noData")} language={language} rawLabel={t("rawJson")}/></div>}
      {current === "acceptance" && acceptancePanel()}
      {current === "summary" && <><button onClick={downloadHandover}><Download size={20} aria-hidden="true"/>{t("download")}</button>{operationDetails()}</>}
      <div className="toolbar form-actions"><button disabled={step === 0 || busy} onClick={() => setStep(previous => previous - 1)}><ArrowLeft size={20} aria-hidden="true"/>{t("previous")}</button><button disabled={step === wizardSteps.length - 1 || busy} onClick={nextWizardStep}>{t("next")}<ArrowRight size={20} aria-hidden="true"/></button></div>
    </>;
  }

  function acceptancePanel() {
    return <section className="panel"><h2>{t("production")}</h2><p><span className="status"><ShieldCheck size={18} aria-hidden="true"/>{status?.acceptance?.productionAuthorized === true ? t("authorized") : t("restricted")}</span></p><p className="muted">{t("productionHelp")}</p>{status?.acceptance?.blockers?.length ? <><h3>{t("blockers")}</h3><ul>{status.acceptance.blockers.map((blocker, index) => <li key={index}>{blocker}</li>)}</ul></> : null}<DataView value={visiblePayload(status?.acceptance || null)} loading={busy} label={t("acceptance")} empty={t("noData")} language={language} rawLabel={t("rawJson")}/></section>;
  }

  function clusterPanel() {
    return <section className="panel" aria-labelledby="cluster-observation-title">
      <h2 id="cluster-observation-title">{t("clusterObservation")}</h2>
      <p className="muted">{t("clusterHelp")}</p>
      <div className="field"><label htmlFor="cluster-operation">{t("clusterOperation")}</label><select id="cluster-operation" disabled={clusterBusy} value={clusterOperationId || selectedOperation?.id || ""} onChange={event=>{setClusterOperationId(event.target.value);setCluster(null);setClusterError("");}}><option value="">{t("chooseOperation")}</option>{operations.map(operation=><option key={operation.id} value={operation.id}>{operation.id} · {operationState(language,operation.state)}</option>)}</select></div>
      <div className="toolbar form-actions"><button disabled={busy || clusterBusy || !(clusterOperationId || selectedOperation?.id)} onClick={()=>void inspectCluster()}><RefreshCw size={20} aria-hidden="true"/>{t("inspectCluster")}</button></div>
      {!operations.length && <p>{t("noPlan")}</p>}
      {clusterError && <div className="alert" role="alert"><TriangleAlert aria-hidden="true"/><p>{t("clusterUnavailable")} {clusterError}</p></div>}
      {(cluster || clusterBusy) && <div className="panel"><DataView value={cluster} loading={clusterBusy} label={t("clusterObservation")} language={language} rawLabel={t("rawJson")}/></div>}
    </section>;
  }

  function databasePanel() {
    return <section className="panel">
      <h2>{t(section==="replication"?"replication":"database")}</h2>
      <p className="muted">{t("databaseObservationHelp")}</p>
      <div className="toolbar">
        {section==="database"?<>
          <button disabled={busy||databaseBusy} onClick={()=>void inspectDatabase("status")}>{t("readDatabaseStatus")}</button>
          <button disabled={busy||databaseBusy} onClick={()=>void inspectDatabase("verify")}>{t("verifyDatabase")}</button>
        </>:<button disabled={busy||databaseBusy} onClick={()=>void inspectDatabase("replication")}>{t("readReplication")}</button>}
      </div>
      {databaseError&&<div className="alert" role="alert"><TriangleAlert aria-hidden="true"/><p>{t("databaseObservationUnavailable")} {databaseError}</p></div>}
      {(databaseObservation || databaseBusy)&&<div className="panel"><DataView value={databaseObservation} loading={databaseBusy} label={t("database")} language={language} rawLabel={t("rawJson")}/></div>}
    </section>;
  }

  return <>
    <a className="skip" href="#main">{t("skip")}</a>
    <header className="topbar"><div className="brand">Medicuria<small>{t("title")}</small></div><div className="toolbar"><span className="muted">{t("noPatientData")}</span><div className="language-group" role="group" aria-label={t("language")}><button lang="en" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>EN</button><button lang="fr" aria-pressed={language === "fr"} onClick={() => setLanguage("fr")}>FR</button></div>{authenticated && <button className="nav-toggle" aria-expanded={navigationOpen} aria-controls="management-navigation" onClick={() => setNavigationOpen(previous => !previous)}><Menu aria-hidden="true" size={20}/>{t("menu")}</button>}</div></header>
    {!authenticated ? <main id="main" className="auth" tabIndex={-1}><h1 ref={heading} tabIndex={-1}>{t("session")}</h1><p>{t("accessHelp")}</p>{error && <div role="alert" className="alert error"><TriangleAlert aria-hidden="true"/><p>{error}</p></div>}<form className="panel stack" onSubmit={event => void signIn(event)}><div className="field"><label htmlFor="bootstrap-token">{t("token")}</label><input id="bootstrap-token" disabled={busy} name="bootstrap-token" type="password" value={token} onChange={event => setToken(event.target.value)} autoComplete="current-password" required maxLength={512} aria-describedby="token-help"/><small id="token-help">{t("tokenHelp")}</small></div><button className="primary" disabled={busy || !token.trim()} type="submit"><LockKeyhole aria-hidden="true" size={20}/>{t("signIn")}</button></form>{busy && <p role="status">{t("loading")}</p>}</main> : <div className="layout">
      <aside id="management-navigation" className={`sidebar${navigationOpen ? " open" : ""}`}><nav aria-label={t("menu")}>{navigation.map(item => {const Icon = icons[item]; return <button key={item} aria-current={section === item ? "page" : undefined} onClick={() => navigate(item)}><Icon size={22} aria-hidden="true"/>{t(item)}</button>;})}</nav></aside>
      <main id="main" aria-busy={busy} tabIndex={-1}><div className="page-heading"><div><h1 tabIndex={-1} ref={heading}>{t(section)}</h1><p className="muted">{t("tagline")}</p></div><button disabled={busy} onClick={() => void refresh()}><RefreshCw aria-hidden="true" size={20}/>{t("refresh")}</button></div>
        {error && <div role="alert" className="alert error"><TriangleAlert aria-hidden="true"/><p><strong>{t("error")}</strong><br/>{displayedError(error)}</p></div>}
        {notice && <p role="status" className="empty-inline">{t(notice)}</p>}
        {busy && <p role="status">{t("loading")}</p>}
        {inventoryBusy && <p role="status">{t("inventoryLoading")}</p>}
        {(section==="overview" || section==="nodes" || section==="services") && clusterPanel()}
        {(section==="database" || section==="replication") && databasePanel()}
        {section === "overview" && (() => {
          const opsNeedle = opsFilter.trim().toLocaleLowerCase();
          const visibleOps = opsNeedle ? operations.filter(op => `${op.id} ${op.kind || ""} ${op.state} ${operationState(language, op.state)}`.toLocaleLowerCase().includes(opsNeedle)) : operations;
          return <>
            <section className="kpi-strip" aria-label={t("overview")}>
              <div className="kpi-card"><span className="kpi-label">{t("version")}</span><strong className="kpi-value">{status?.version || t("unknown")}</strong></div>
              <div className="kpi-card"><span className="kpi-label">{t("commissioned")}</span><strong className="kpi-value">{status?.commissioned === true ? t("locked") : status?.commissioned === false ? t("unlocked") : t("unknown")}</strong></div>
              <div className="kpi-card"><span className="kpi-label">{t("production")}</span><strong className="kpi-value">{status?.acceptance?.productionAuthorized === true ? t("authorized") : t("restricted")}</strong></div>
              <div className="kpi-card"><span className="kpi-label">{t("operations")}</span><strong className="kpi-value">{operations.length}</strong></div>
            </section>
            {!status?.commissioned && <div className="toolbar"><button className="primary" onClick={() => navigate("installation")}><Wrench size={18} aria-hidden="true"/>{t("openWizard")}</button></div>}
            {acceptancePanel()}
            <section className="panel">
              <div className="page-heading">
                <h2>{t("operations")}</h2>
                {operations.length > 0 && <div className="field filter" style={{margin:0}}><label htmlFor="ops-filter" className="screen-reader">{t("filterOperations")}</label><input id="ops-filter" type="search" value={opsFilter} onChange={event => setOpsFilter(event.target.value)} placeholder={t("filterOperations")}/></div>}
              </div>
              {!operations.length ? <p>{t("noOperations")}</p> : !visibleOps.length ? <p className="muted">{t("noMatches")}</p> : <div className="operation-list">{visibleOps.map(operation => <article key={operation.id} className="operation-row"><h3>{operation.kind || t("operation")}</h3><p><code>{operation.id}</code></p><p><span className="status">{operationState(language, operation.state)}</span></p><button onClick={() => showOperation(operation)}>{t("view")}</button></article>)}</div>}
            </section>
          </>;
        })()}
        {section === "installation" && (status?.commissioned ? <div className="alert"><LockKeyhole aria-hidden="true"/><p>{t("commissioningHelp")}</p></div> : <section className="panel"><p>{t("wizardHelp")}</p><label htmlFor="wizard-progress" className="screen-reader">{t("steps")}</label><progress id="wizard-progress" className="progress" value={step + 1} max={wizardSteps.length}/><div className="wizard-layout"><ol className="steps" aria-label={t("steps")}>{wizardSteps.map((item, index) => <li key={`${item}-${index}`} className={step === index ? "current-step" : undefined}><button aria-current={step === index ? "step" : undefined} onClick={() => setStep(index)}>{index + 1}. {t(item)}</button></li>)}</ol><div className="wizard-content">{wizardContent()}</div></div></section>)}
        {section !== "overview" && section !== "installation" && (() => {
          const sectionLoading = busy || inventoryBusy || (section === "diagnostics" && discoveryBusy);
          const skeletonVariant = ["nodes", "services", "audit", "alerts", "certificates"].includes(section) ? "table" : "structured";
          const facts = sectionFacts(section, status, inventory, discovery);
          return <section className="panel">
            {facts.length > 0 && <section className="kpi-strip" aria-label={t("sectionSummary")}>{facts.map(fact => <div key={fact.key} className="kpi-card" data-tone={fact.tone}>
              <span className="kpi-label">{t(fact.key)}</span>
              <strong className="kpi-value">{fact.value === null ? <span className="muted">{t("notReported")}</span> : typeof fact.value === "boolean" ? t(fact.value ? "yes" : "no") : typeof fact.value === "number" ? fact.value.toLocaleString(language === "fr" ? "fr-FR" : "en-GB") : formatFact(fact.value, language)}</strong>
            </div>)}</section>}
            {sectionData ? <div className="field filter"><label htmlFor="entry-filter">{t("filterSection")}</label><input id="entry-filter" type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder={t("search")}/></div> : null}
            {filteredData || (!filter && sectionLoading)
              ? <DataView value={filteredData} loading={sectionLoading} skeletonVariant={skeletonVariant} label={t(section)} language={language} rawLabel={t("rawJson")}/>
              : <div className="no-data"><h2>{filter ? t("noMatches") : t("noData")}</h2><p>{t("noDataHelp")}</p></div>}
            {section === "diagnostics" && <div className="toolbar form-actions"><button onClick={() => void discover()} disabled={busy}>{t("discover")}</button><button onClick={downloadHandover}><Download size={20} aria-hidden="true"/>{t("download")}</button></div>}
          </section>;
        })()}
        <footer>{sourceTime ? <>{t("source")} <time dateTime={sourceTime}>{new Date(sourceTime).toLocaleString(language === "fr" ? "fr-FR" : "en-GB")}</time></> : t("unknown")}</footer>
      </main>
    </div>}
    <dialog ref={dialog} aria-labelledby="confirm-title" onCancel={() => {setConfirmation(""); setApproval("");}}><h2 id="confirm-title">{t("confirmTitle")}</h2><p>{t("confirmHelp")}</p><p><code>{selectedOperation?.id}</code></p><div className="stack"><div className="field"><label htmlFor="confirmation-id">{t("confirmInput")}</label><input id="confirmation-id" value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off"/></div><div className="field"><label htmlFor="approval-reference">{t("approval")}</label><input id="approval-reference" value={approval} onChange={event => setApproval(event.target.value)} maxLength={256}/></div></div><div className="toolbar form-actions"><button className="primary" disabled={busy || confirmation !== selectedOperation?.id} onClick={() => void changeOperation("execute")}>{t("confirmAction")}</button><button disabled={busy} onClick={() => {dialog.current?.close(); setConfirmation(""); setApproval("");}}>{t("close")}</button></div></dialog>
    <dialog ref={reloadDialog} aria-labelledby="reload-draft-title"><h2 id="reload-draft-title">{t("confirmReloadTitle")}</h2><p>{t("discardDraft")}</p><div className="toolbar form-actions"><button className="primary" disabled={busy} onClick={() => void executeReloadDraft()}>{t("confirmReloadAction")}</button><button disabled={busy} onClick={() => reloadDialog.current?.close()}>{t("close")}</button></div></dialog>
    <dialog ref={cancelDialog} aria-labelledby="cancel-op-title"><h2 id="cancel-op-title">{t("cancelConfirmTitle")}</h2><p>{t("cancelConfirmBody")}</p>{selectedOperation && <p><code>{selectedOperation.id}</code></p>}<div className="toolbar form-actions"><button className="primary" disabled={busy} onClick={() => void changeOperation("cancel")}>{t("cancelConfirmAction")}</button><button disabled={busy} onClick={() => cancelDialog.current?.close()}>{t("close")}</button></div></dialog>
  </>;
}

/** A fact value as text: a state code in words, a timestamp in the reader's language, anything else as given. */
function formatFact(value: string, language: Language): string {
  if (/^[A-Z][A-Z_]+$/.test(value)) {
    const named = operationState(language, value);
    if (named !== value) return named;
    const words = value.replace(/_/g, " ").toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && Number.isFinite(Date.parse(value))) return new Date(value).toLocaleString(language === "fr" ? "fr-FR" : "en-GB");
  return value;
}

const ACRONYMS: Record<string, string> = {id:"ID",cpu:"CPU",cpus:"CPUs",ha:"HA",tls:"TLS",dns:"DNS",url:"URL",uri:"URI",wal:"WAL",kms:"KMS",hsm:"HSM",oidc:"OIDC",rls:"RLS",sql:"SQL",api:"API",ip:"IP",ram:"RAM",gb:"GB",mb:"MB",sha256:"SHA-256"};

function humanLabel(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  if (!spaced) return key;
  return spaced.split(/\s+/).map((word, idx) => {
    const lower = word.toLowerCase();
    if (ACRONYMS[lower]) return ACRONYMS[lower];
    return idx === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  }).join(" ");
}

function statusTone(value: string): "good" | "warning" | "danger" | null {
  const upper = value.toUpperCase();
  if (["PASS","PASSED","OK","READY","HEALTHY","COMPLETED","ACTIVE","AUTHORIZED"].includes(upper)) return "good";
  if (["WARN","WARNING","PLANNED","PAUSED","VALIDATING","AWAITING_APPROVAL","RETRYING","RECOVERING","PENDING","RUNNING"].includes(upper)) return "warning";
  if (["FAIL","FAILED","ERROR","BLOCKED","DENIED","CRITICAL","REQUIRES_INTERVENTION","CANCELLED","UNAVAILABLE"].includes(upper)) return "danger";
  return null;
}

function formatPrimitive(value: unknown, language: Language): React.ReactNode {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return translate(language, value ? "yes" : "no");
  if (typeof value === "number") return value.toLocaleString(language === "fr" ? "fr-FR" : "en-GB");
  if (typeof value === "string") {
    const tone = statusTone(value);
    if (tone) return <span className="data-status" data-tone={tone}>{operationState(language, value)}</span>;
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
      const parsed = Date.parse(value);
      if (Number.isFinite(parsed)) return new Date(parsed).toLocaleString(language === "fr" ? "fr-FR" : "en-GB");
    }
    return value;
  }
  return JSON.stringify(value);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function summarizeInline(value: unknown, language: Language): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return translate(language, value ? "yes" : "no");
  if (typeof value === "number") return value.toLocaleString(language === "fr" ? "fr-FR" : "en-GB");
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    if (!value.length) return "—";
    if (value.every(item => item === null || typeof item !== "object")) return value.map(item => summarizeInline(item, language)).join(", ");
    return `${value.length} ${translate(language, "nestedEntries")}`;
  }
  const entries = Object.entries(value as Record<string, unknown>).slice(0, 4);
  if (!entries.length) return "—";
  return entries.map(([k, v]) => `${humanLabel(k)}: ${summarizeInline(v, language)}`).join(" · ");
}

function StructuredValue({value, language, depth = 0}: {value: unknown; language: Language; depth?: number}): React.ReactNode {
  if (value === null || value === undefined) return <p className="muted">—</p>;
  if (typeof value !== "object") return <span>{formatPrimitive(value, language)}</span>;
  if (Array.isArray(value)) {
    if (!value.length) return <p className="muted">—</p>;
    if (value.every(isPlainRecord)) {
      const columns = Array.from(new Set(value.flatMap(row => Object.keys(row)))).slice(0, 8);
      if (columns.length > 0) {
        return <div className="data-table-wrap"><table className="data-table">
          <thead><tr>{columns.map(col => <th key={col} scope="col" data-numeric={value.every(row => typeof row[col] === "number" || row[col] === undefined) ? "true" : undefined}>{humanLabel(col)}</th>)}</tr></thead>
          <tbody>{value.map((row, idx) => <tr key={idx}>{columns.map(col => {
            const cell = row[col];
            const numeric = typeof cell === "number";
            return <td key={col} data-numeric={numeric ? "true" : undefined}>{isPlainRecord(cell) || Array.isArray(cell) ? <span className="muted">{summarizeInline(cell, language)}</span> : formatPrimitive(cell, language)}</td>;
          })}</tr>)}</tbody>
        </table></div>;
      }
    }
    return <ul className="data-list">{value.map((item, idx) => <li key={idx}>{typeof item === "object" && item !== null ? <StructuredValue value={item} language={language} depth={depth + 1}/> : formatPrimitive(item, language)}</li>)}</ul>;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (!entries.length) return <p className="muted">—</p>;
  const scalars = entries.filter(([, item]) => item === null || typeof item !== "object");
  const nested = entries.filter(([, item]) => item !== null && typeof item === "object");
  return <div className="structured-data">
    {scalars.length > 0 && <dl className="kv-grid">{scalars.map(([key, item]) => <div key={key} className="kv-item"><dt>{humanLabel(key)}</dt><dd>{formatPrimitive(item, language)}</dd></div>)}</dl>}
    {nested.map(([key, item]) => <div key={key} className="data-group">
      <h4 className="data-group-title">{humanLabel(key)}</h4>
      {depth < 5 ? <StructuredValue value={item} language={language} depth={depth + 1}/> : <p className="muted">{summarizeInline(item, language)}</p>}
    </div>)}
  </div>;
}

export function DataViewSkeleton({label, language, variant = "structured"}: {label: string; language: Language; variant?: "structured" | "table"}) {
  const loadingText = translate(language, "loading");
  return (
    <div
      className="data-view data-skeleton"
      role="status"
      aria-busy="true"
      aria-label={`${label} — ${loadingText}`}
    >
      <span className="screen-reader">{loadingText}</span>
      <div className="skeleton-kv-grid" aria-hidden="true">
        {Array.from({length: 4}, (_, index) => (
          <div key={index} className="skeleton-kv-item">
            <span className="skeleton-bar skeleton-label"/>
            <span className="skeleton-bar skeleton-value"/>
          </div>
        ))}
      </div>
      {variant === "table" ? (
        <div className="skeleton-table" aria-hidden="true">
          <div className="skeleton-table-head">
            <span className="skeleton-bar skeleton-cell"/>
            <span className="skeleton-bar skeleton-cell"/>
            <span className="skeleton-bar skeleton-cell"/>
          </div>
          {Array.from({length: 3}, (_, rowIndex) => (
            <div key={rowIndex} className="skeleton-table-row">
              <span className="skeleton-bar skeleton-cell"/>
              <span className="skeleton-bar skeleton-cell skeleton-cell-wide"/>
              <span className="skeleton-bar skeleton-cell skeleton-cell-short"/>
            </div>
          ))}
        </div>
      ) : (
        <div className="skeleton-group" aria-hidden="true">
          <span className="skeleton-bar skeleton-heading"/>
          <span className="skeleton-bar skeleton-line"/>
          <span className="skeleton-bar skeleton-line skeleton-line-short"/>
        </div>
      )}
    </div>
  );
}

export function DataView({
  value,
  label,
  empty,
  language,
  loading = false,
  skeletonVariant = "structured",
}: {
  value: unknown;
  label: string;
  empty?: string;
  language: Language;
  rawLabel?: string;
  loading?: boolean;
  skeletonVariant?: "structured" | "table";
}) {
  const hasValue = value !== null && value !== undefined;
  if (loading && !hasValue) {
    return <DataViewSkeleton label={label} language={language} variant={skeletonVariant}/>;
  }
  if (!hasValue) return <p>{empty || "—"}</p>;
  const sanitized = visiblePayload(value);
  return (
    <div className="data-view" role="region" aria-label={label} aria-busy={loading || undefined} tabIndex={0}>
      {loading && (
        <div className="skeleton-refresh-bar" role="status" aria-label={translate(language, "loading")}>
          <span className="skeleton-refresh-indicator" aria-hidden="true"/>
          <span>{translate(language, "loading")}</span>
        </div>
      )}
      <StructuredValue value={sanitized} language={language}/>
    </div>
  );
}

function filterPayload(value: unknown, query: string): unknown {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return value;
  if (Array.isArray(value)) {const matches = value.filter(item => JSON.stringify(item).toLocaleLowerCase().includes(needle)); return matches.length ? matches : null;}
  if (value && typeof value === "object") {
    const matches = Object.entries(value).map(([key, item]) => [key, filterPayload(item, query)]).filter(([, item]) => item !== null);
    return matches.length ? Object.fromEntries(matches) : null;
  }
  return JSON.stringify(value).toLocaleLowerCase().includes(needle) ? value : null;
}

createRoot(document.getElementById("root")!).render(<App/>);
