/** Fields of the installation wizard, stage by stage, with their checks. */
import React, {useEffect, useRef, useState} from "react";
import {Plus, Trash2, ShieldCheck} from "lucide-react";
import moduleRegister from "../../../registers/canonical-modules.json";
import {configuredNodes, nodeRoles, roleCounts, updateValue, valueAt} from "./configuration";
import type {ConfigurationPath} from "./configuration";
import {translate} from "./i18n";
import type {TranslationKey} from "./i18n";
import type {JsonRecord, Language} from "./model";

interface Props {
  stage: string;
  config: JsonRecord;
  language: Language;
  disabled: boolean;
  inventory: JsonRecord | null;
  onChange: (config: JsonRecord) => void;
}

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  language: Language;
  required?: boolean;
  pattern?: string;
  maxLength?: number;
  help?: string;
}

function TextField(props: TextFieldProps) {
  const [touched, setTouched] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {input.current?.setCustomValidity("");}, [props.value, props.language]);
  const missing = Boolean(props.required && !props.value.trim());
  const mismatch = Boolean(props.pattern && props.value && !new RegExp(`^(?:${props.pattern})$`).test(props.value));
  const invalid = touched && (missing || mismatch);
  const error = translate(props.language, missing ? "requiredValue" : "invalidValue");
  return <div className="field">
    <label htmlFor={props.id}>{props.label}</label>
    <input
      ref={input}
      id={props.id}
      value={props.value}
      disabled={props.disabled}
      required={props.required}
      pattern={props.pattern}
      maxLength={props.maxLength || 512}
      autoComplete="off"
      aria-invalid={invalid || undefined}
      aria-describedby={[props.help ? `${props.id}-help` : "", invalid ? `${props.id}-error` : ""].filter(Boolean).join(" ") || undefined}
      onChange={event => {event.currentTarget.setCustomValidity(""); props.onChange(event.target.value);}}
      onBlur={() => setTouched(true)}
      onInvalid={event => {setTouched(true); event.currentTarget.setCustomValidity(error);}}
    />
    {props.help && <small id={`${props.id}-help`}>{props.help}</small>}
    {invalid && <span className="field-error" id={`${props.id}-error`}>{error}</span>}
  </div>;
}

export function WizardFields({stage, config, language, disabled, inventory, onChange}: Props) {
  const t = (key: TranslationKey) => translate(language, key);
  const read = (path: ConfigurationPath) => valueAt(config, path);
  const write = (path: ConfigurationPath, value: unknown) => onChange(updateValue(config, path, value));
  const text = (path: ConfigurationPath) => typeof read(path) === "string" ? read(path) as string : "";
  const nodes = configuredNodes(config);

  function field(id: string, label: TranslationKey, path: ConfigurationPath, options: Partial<Pick<TextFieldProps, "pattern" | "maxLength" | "help" | "required">> = {}) {
    return <TextField id={id} label={t(label)} value={text(path)} language={language} disabled={disabled} onChange={value => write(path, value)} required {...options}/>;
  }

  function toggle(id: string, label: TranslationKey, path: ConfigurationPath, mandatory = false) {
    return <div className="checkbox-field">
      <label htmlFor={id}>
        <input id={id} type="checkbox" checked={read(path) === true} disabled={disabled || mandatory} onChange={event => write(path, event.target.checked)}/>
        <span>{t(label)}</span>
      </label>
      {mandatory && <small>{t("requiredSecurityControl")}</small>}
    </div>;
  }

  function topology() {
    const counts = roleCounts(config);
    return <>
      <h3>{t("configuredTopology")}</h3>
      <dl className="summary-list">
        {nodeRoles.map(role => <React.Fragment key={role}><dt>{t(`role_${role}` as TranslationKey)}</dt><dd>{counts[role]}</dd></React.Fragment>)}
      </dl>
      <p className="muted">{t("topologyValidationHelp")}</p>
      {text(["spec", "profile"]) === "enterprise-ha" && <div className="alert"><p>{t("twoNodeTradeoff")}</p></div>}
    </>;
  }

  function modules() {
    const gates = inventory?.productionReleaseGates;
    const ids = gates && typeof gates === "object" ? (gates as JsonRecord).issue71Modules : undefined;
    const gated = Array.isArray(ids) ? ids : null;
    return <>
      <p>{t("moduleGovernanceHelp")}</p>
      <div className="module-list">
        {moduleRegister.module_register.map(module => <article className="module-row" key={module.id}>
          <strong>{module.id}</strong>
          <span>{gated === null ? t("unknown") : gated.includes(module.id) ? t("independentReviewRequired") : t("existingModuleConfiguration")}</span>
        </article>)}
      </div>
      <p className="muted">{t("moduleInventorySource")}</p>
    </>;
  }

  function review() {
    const rows: [TranslationKey, ConfigurationPath][] = [
      ["installationName", ["metadata", "name"]],
      ["profile", ["spec", "profile"]],
      ["hospitalName", ["spec", "hospital", "name"]],
      ["country", ["spec", "hospital", "country"]],
      ["timezone", ["spec", "hospital", "timezone"]],
      ["defaultLanguage", ["spec", "hospital", "defaultLanguage"]],
      ["supportedLanguages", ["spec", "hospital", "supportedLanguages"]],
      ["hostname", ["spec", "network", "hostname"]],
      ["internetRequired", ["spec", "network", "internetRequired"]],
      ["tlsRequired", ["spec", "network", "tlsEnabled"]],
      ["databaseEngine", ["spec", "database", "engine"]],
      ["databaseVersion", ["spec", "database", "version"]],
      ["replicationEnabled", ["spec", "database", "replicationEnabled"]],
      ["databaseHA", ["spec", "database", "highAvailability"]],
      ["oidcRequired", ["spec", "security", "oidcEnabled"]],
      ["kmsRequired", ["spec", "security", "kmsRequired"]],
      ["secretProvider", ["spec", "security", "secretProvider"]],
      ["backupDestination", ["spec", "backups", "destinationRef"]],
      ["backupsEnabled", ["spec", "backups", "enabled"]],
      ["walArchiving", ["spec", "backups", "continuousWalArchiving"]],
      ["backupEncryption", ["spec", "backups", "encryptionRequired"]],
      ["backupVerification", ["spec", "backups", "restoreVerificationRequired"]],
      ["namespace", ["spec", "installation", "namespace"]],
      ["clusterContext", ["spec", "installation", "context"]],
      ["valuesFile", ["spec", "installation", "valuesFile"]],
      ["valuesDigest", ["spec", "installation", "valuesSHA256"]],
      ["manifestDigest", ["spec", "release", "manifestSHA256"]]
    ];
    return <>
      <div className="grid">
        {field("installation-name", "installationName", ["metadata", "name"], {pattern:"[a-z][a-z0-9-]{0,61}"})}
        {field("installation-namespace", "namespace", ["spec", "installation", "namespace"], {pattern:"[a-z][a-z0-9-]{0,61}"})}
        {field("installation-context", "clusterContext", ["spec", "installation", "context"], {pattern:"[A-Za-z0-9][A-Za-z0-9._:/@-]{0,127}"})}
        {field("installation-values", "valuesFile", ["spec", "installation", "valuesFile"])}
        {field("installation-values-digest", "valuesDigest", ["spec", "installation", "valuesSHA256"], {pattern:"[a-fA-F0-9]{64}", help:t("digestHelp")})}
        {field("installation-manifest-digest", "manifestDigest", ["spec", "release", "manifestSHA256"], {pattern:"[a-fA-F0-9]{64}", help:t("digestHelp")})}
      </div>
      <h3 className="form-actions">{t("configurationReview")}</h3>
      <dl className="summary-list">
        {rows.map(([label, path]) => {
          const value=read(path);
          const displayed=typeof value==="boolean"?t(value?"yes":"no"):Array.isArray(value)?value.join(", "):typeof value==="string"&&value?value:t("notConfigured");
          return <React.Fragment key={label}><dt>{t(label)}</dt><dd>{displayed}</dd></React.Fragment>;
        })}
      </dl>
      <h3 className="form-actions">{t("nodes")}</h3>
      {nodes.map((node,index)=><dl className="summary-list review-node" key={index}>
        <dt>{t("nodeName")}</dt><dd>{typeof node.name==="string"&&node.name?node.name:t("notConfigured")}</dd>
        <dt>{t("nodeAddress")}</dt><dd>{typeof node.address==="string"&&node.address?node.address:t("notConfigured")}</dd>
        <dt>{t("nodeRoles")}</dt><dd>{Array.isArray(node.roles)?node.roles.map(role=>nodeRoles.includes(role as typeof nodeRoles[number])?t(`role_${String(role)}` as TranslationKey):String(role)).join(", "):t("notConfigured")}</dd>
      </dl>)}
      <div className="form-actions">{topology()}</div>
      <div className="alert"><ShieldCheck aria-hidden="true"/><p>{t("reviewAuthorityHelp")}</p></div>
    </>;
  }

  return <form id="wizard-fields" onSubmit={event => event.preventDefault()}>
    {stage === "profile" && <div className="field">
      <label htmlFor="deployment-profile">{t("profile")}</label>
      <select id="deployment-profile" disabled={disabled} value={text(["spec", "profile"])} onChange={event => write(["spec", "profile"], event.target.value)}>
        {[["standalone-standard", "profileA"], ["enterprise-ha", "profileB"], ["mission-critical", "profileC"], ["private-cloud", "profileD"], ["air-gapped", "profileE"]].map(([value, label]) => <option key={value} value={value}>{t(label as TranslationKey)}</option>)}
      </select>
      <small>{t("profileQualificationHelp")}</small>
    </div>}
    {stage === "hospital" && <>
      <div className="grid">
        {field("hospital-name", "hospitalName", ["spec", "hospital", "name"])}
        {field("hospital-country", "country", ["spec", "hospital", "country"], {pattern:"[A-Z]{2}", maxLength:2, help:t("countryHelp")})}
        {field("hospital-timezone", "timezone", ["spec", "hospital", "timezone"], {help:t("timezoneHelp")})}
        <div className="field"><label htmlFor="hospital-language">{t("defaultLanguage")}</label><select id="hospital-language" value={text(["spec", "hospital", "defaultLanguage"])} disabled={disabled} onChange={event => {
          const current=read(["spec", "hospital", "supportedLanguages"]);
          let next=updateValue(config,["spec", "hospital", "defaultLanguage"],event.target.value);
          next=updateValue(next,["spec", "hospital", "supportedLanguages"],Array.from(new Set([...(Array.isArray(current)?current:[]),event.target.value])));
          onChange(next);
        }}><option value="en">English</option><option value="fr">Français</option></select></div>
      </div>
      <fieldset><legend>{t("supportedLanguages")}</legend>{["en", "fr"].map(locale => {
        const supported=read(["spec", "hospital", "supportedLanguages"]);
        const selected=Array.isArray(supported)?supported:[];
        return <label className="check-label" key={locale}><input type="checkbox" checked={selected.includes(locale)} disabled={disabled || locale===text(["spec", "hospital", "defaultLanguage"])} onChange={event => write(["spec", "hospital", "supportedLanguages"],event.target.checked?[...selected,locale]:selected.filter(item=>item!==locale))}/>{locale === "en" ? "English" : "Français"}</label>;
      })}<small>{t("defaultLanguageRequired")}</small></fieldset>
    </>}
    {stage === "network" && <>
      {field("network-hostname", "hostname", ["spec", "network", "hostname"], {pattern:"[a-zA-Z0-9][a-zA-Z0-9.-]+"})}
      {toggle("network-internet", "internetRequired", ["spec", "network", "internetRequired"])}
      {toggle("network-tls", "tlsRequired", ["spec", "network", "tlsEnabled"], true)}
      {text(["spec", "profile"]) === "air-gapped" && <p className="muted">{t("airGapInternetHelp")}</p>}
    </>}
    {stage === "nodes" && <>
      {nodes.length === 0 && <p className="empty-inline">{t("addFirstNode")}</p>}
      {nodes.map((node, index) => <fieldset key={index} className="node-form"><legend>{t("node")} {index + 1}</legend>
        <div className="grid">
          {field(`node-${index}-name`, "nodeName", ["spec", "nodes", index, "name"], {pattern:"[a-z][a-z0-9-]{0,61}"})}
          {field(`node-${index}-address`, "nodeAddress", ["spec", "nodes", index, "address"], {pattern:"[a-zA-Z0-9][a-zA-Z0-9.:-]*"})}
        </div>
        <fieldset><legend>{t("nodeRoles")}</legend><div className="role-grid">{nodeRoles.map(role => {
          const roles=Array.isArray(node.roles)?node.roles:[];
          return <label className="check-label" key={role}><input type="checkbox" checked={roles.includes(role)} disabled={disabled} onChange={event => write(["spec", "nodes", index, "roles"],event.target.checked?[...roles,role]:roles.filter(item=>item!==role))}/>{t(`role_${role}` as TranslationKey)}</label>;
        })}</div>{(!Array.isArray(node.roles)||!node.roles.length) && <p className="field-error">{t("nodeRolesRequired")}</p>}</fieldset>
        <button type="button" disabled={disabled} onClick={() => write(["spec", "nodes"],nodes.filter((_,position)=>position!==index))}><Trash2 size={20} aria-hidden="true"/>{t("removeNode")}</button>
      </fieldset>)}
      <button type="button" disabled={disabled || nodes.length >= 128} onClick={() => write(["spec", "nodes"],[...nodes,{name:"",address:"",roles:[]}])}><Plus size={20} aria-hidden="true"/>{t("addNode")}</button>
      <p className="muted">{t("nodeScopeHelp")}</p>
    </>}
    {stage === "database" && <>
      <dl className="summary-list"><dt>{t("databaseEngine")}</dt><dd>{text(["spec", "database", "engine"]) || t("notConfigured")}</dd><dt>{t("databaseVersion")}</dt><dd>{text(["spec", "database", "version"]) || t("notConfigured")}</dd></dl>
      {toggle("database-replication", "replicationEnabled", ["spec", "database", "replicationEnabled"])}
      {toggle("database-ha", "databaseHA", ["spec", "database", "highAvailability"])}
      <p className="muted">{t("databaseBoundaryHelp")}</p>
    </>}
    {stage === "identity" && <>
      {toggle("identity-oidc", "oidcRequired", ["spec", "security", "oidcEnabled"],true)}
      {field("identity-provider", "secretProvider", ["spec", "security", "secretProvider"])}
      <p className="muted">{t("identityConfigurationHelp")}</p>
    </>}
    {stage === "keys" && <>
      {toggle("keys-required", "kmsRequired", ["spec", "security", "kmsRequired"],true)}
      {toggle("security-tls", "tlsRequired", ["spec", "security", "tlsRequired"],true)}
      <p>{t("keyCustodyHelp")}</p>
    </>}
    {stage === "storage" && <>
      {field("storage-backup-reference", "backupDestination", ["spec", "backups", "destinationRef"], {pattern:"secret://[A-Za-z0-9/_-]+", help:t("backupReferenceHelp")})}
      {field("storage-values-file", "valuesFile", ["spec", "installation", "valuesFile"])}
      <p className="muted">{t("storageConfigurationHelp")}</p>
    </>}
    {stage === "backups" && <>
      {toggle("backup-enabled", "backupsEnabled", ["spec", "backups", "enabled"],true)}
      {toggle("backup-wal", "walArchiving", ["spec", "backups", "continuousWalArchiving"],true)}
      {toggle("backup-encryption", "backupEncryption", ["spec", "backups", "encryptionRequired"],true)}
      {toggle("backup-restore", "backupVerification", ["spec", "backups", "restoreVerificationRequired"],true)}
      {field("backup-destination", "backupDestination", ["spec", "backups", "destinationRef"], {pattern:"secret://[A-Za-z0-9/_-]+"})}
      <p className="muted">{t("backupEvidenceHelp")}</p>
    </>}
    {stage === "ha" && topology()}
    {stage === "modules" && modules()}
    {stage === "review" && review()}
  </form>;
}
