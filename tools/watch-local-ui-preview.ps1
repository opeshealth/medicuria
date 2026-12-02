#requires -Version 7.0
<# Local synthetic preview only. This helper is not production deployment tooling.
   Publishes a checked build and verifies the installed desktop sign-in over HTTPS.
   Launch a watcher with Start-Process pwsh -WindowStyle Hidden, as the coordinator directs.
#>
[CmdletBinding()]
param(
 [Parameter(Mandatory)][string]$RepositoryRoot,
 [string]$RunRoot='C:\medicuria\local-run',
 [string]$OverlayFile,
 [string]$WebContainer='medicuria-local-web-1',
 [uri]$PreviewUri='https://web-synthetic.test:13443/workforce',
 [switch]$Watch,
 [switch]$SkipInitialPublish
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$RepositoryRoot=[IO.Path]::GetFullPath($RepositoryRoot)
$RunRoot=[IO.Path]::GetFullPath($RunRoot)
if(!$OverlayFile){$OverlayFile=Join-Path $RunRoot 'compose.unified-live.json'}
$OverlayFile=[IO.Path]::GetFullPath($OverlayFile)
if($PreviewUri.Scheme -ne 'https'){throw 'Preview verification requires normal HTTPS.'}
function Assert-Child([string]$Path,[string]$Root){
 $absolute=[IO.Path]::GetFullPath($Path);$prefix=$Root.TrimEnd('\','/')+[IO.Path]::DirectorySeparatorChar
 if(!$absolute.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)){throw 'Target is outside the explicitly selected root.'}
 $parent=$absolute
 while($parent -and $parent.StartsWith($Root,[StringComparison]::OrdinalIgnoreCase)){
  if(Test-Path -LiteralPath $parent){if((Get-Item -LiteralPath $parent).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse-point targets are not allowed.'}}
  $parent=[IO.Path]::GetDirectoryName($parent)
 }
 return $absolute
}
$OverlayFile=Assert-Child $OverlayFile $RunRoot
$buildRoot=Assert-Child (Join-Path $RunRoot 'preview-builds') $RunRoot
$nextSource=Assert-Child (Join-Path $RepositoryRoot 'apps\web\.next') $RepositoryRoot
$tsconfig=Assert-Child (Join-Path $RepositoryRoot 'apps\web\tsconfig.json') $RepositoryRoot
$watchRoots=@('apps\web\app','apps\web\components','apps\web\lib','apps\web\proxy.ts','packages\ux-core\src')|ForEach-Object{Assert-Child (Join-Path $RepositoryRoot $_) $RepositoryRoot}
if(!(Test-Path -LiteralPath $OverlayFile -PathType Leaf)){throw 'Existing preview overlay is required; no stack initialization is performed.'}
function Hash-Bytes([byte[]]$Bytes){return [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($Bytes))}
function Source-Fingerprint{
 $lines=foreach($root in $watchRoots){Get-ChildItem -LiteralPath $root -File -Recurse|Where-Object{!$_.Name.StartsWith('.env')}|ForEach-Object{$_.FullName+'|'+$_.Length+'|'+$_.LastWriteTimeUtc.Ticks}}
 return Hash-Bytes ([Text.Encoding]::UTF8.GetBytes(($lines|Sort-Object)-join "`n"))
}
function Canonical($Value){
 if($Value -is [Collections.IDictionary]){$ordered=[ordered]@{};foreach($key in ($Value.Keys|Sort-Object)){$ordered[$key]=Canonical $Value[$key]};return $ordered}
 if($Value -is [array]){return ,@($Value|ForEach-Object{Canonical $_})}
 return $Value
}
function Restore-GeneratedTsconfig([byte[]]$Before){
 $after=[IO.File]::ReadAllBytes($tsconfig)
 if((Hash-Bytes $Before) -eq (Hash-Bytes $after)){return}
 $original=[Text.Encoding]::UTF8.GetString($Before)|ConvertFrom-Json -AsHashtable
 $current=[Text.Encoding]::UTF8.GetString($after)|ConvertFrom-Json -AsHashtable
 $a=$original.compilerOptions;$b=$current.compilerOptions
 if($b.jsx -eq 'react-jsx'){$b.jsx=$a.jsx}
 if(!$a.ContainsKey('plugins') -and $b.ContainsKey('plugins')){
  $remaining=@($b.plugins|Where-Object{$_.name -ne 'next'})
  if($remaining.Count -eq 0){$b.Remove('plugins')}else{$b.plugins=$remaining}
 }
 if($original.include -notcontains '.next/dev/types/**/*.ts'){$current.include=@($current.include|Where-Object{$_ -ne '.next/dev/types/**/*.ts'})}
 $expected=ConvertTo-Json -InputObject (Canonical $original) -Depth 100 -Compress
 $normalized=ConvertTo-Json -InputObject (Canonical $current) -Depth 100 -Compress
 if($expected -eq $normalized -and (Hash-Bytes ([IO.File]::ReadAllBytes($tsconfig))) -eq (Hash-Bytes $after)){
  [IO.File]::WriteAllBytes($tsconfig,$Before)
 }else{Write-Warning 'Configuration contains other edits; it was preserved rather than restored.'}
}
function Invoke-Checked([string]$Command,[string[]]$Arguments){
 & $Command @Arguments
 if($LASTEXITCODE -ne 0){throw "$Command failed; preview publication stopped."}
}
function Compose-Arguments{
 # Read only Compose identity/path labels, never container environment or credentials.
 $project=& docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' $WebContainer
 if($LASTEXITCODE -ne 0 -or !$project){throw 'Existing web container/Compose project is required.'}
 $fileLabel=& docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' $WebContainer
 if($LASTEXITCODE -ne 0 -or !$fileLabel){throw 'Existing Compose configuration paths are required.'}
 $files=@($fileLabel.Split(',')|ForEach-Object{[IO.Path]::GetFullPath($_.Trim())})
 if($files -notcontains $OverlayFile){throw 'The selected overlay is not part of the existing web container project.'}
 $arguments=@('compose','--project-name',$project.Trim())
 $environmentFile=Assert-Child (Join-Path $RunRoot 'synthetic-local.env') $RunRoot
 if(!(Test-Path -LiteralPath $environmentFile -PathType Leaf)){throw 'Existing synthetic environment file is required; no replacement configuration is generated.'}
 $arguments+=@('--env-file',$environmentFile,'--profile','needs-governed-config')
 foreach($file in $files){if(!(Test-Path -LiteralPath $file -PathType Leaf)){throw 'An existing Compose file is unavailable.'};$arguments+=@('-f',$file)}
 return ,$arguments
}
function Verify-Preview{
 $handler=[Net.Http.HttpClientHandler]::new()
 $handler.AllowAutoRedirect=$false
 $handler.UseCookies=$false
 $client=[Net.Http.HttpClient]::new($handler)
 $client.Timeout=[TimeSpan]::FromSeconds(8)
 try{
  for($attempt=0;$attempt -lt 15;$attempt++){
   try{
    $page=$client.GetStringAsync($PreviewUri).GetAwaiter().GetResult()
    if(!$page.Contains('<html')){throw 'Workspace did not return HTML.'}
    $login=$client.GetStringAsync([uri]::new($PreviewUri,'/login')).GetAwaiter().GetResult()
    if(!$login.Contains('<main')){throw 'Sign-in page did not render.'}
    if($login.Contains('data-testid="demo-panel"')){
     $start=$client.GetAsync([uri]::new($PreviewUri,'/api/operations/auth/start')).GetAwaiter().GetResult()
     try{
      $destination=$start.Headers.Location
      if([int]$start.StatusCode -ne 302 -or !$destination -or !$destination.IsAbsoluteUri -or $destination.Scheme -ne 'https' -or $destination.Host -ne 'oidc-synthetic.test'){
       throw 'The local demo cannot start its configured sign-in.'
      }
     }finally{$start.Dispose()}
    }
    return
   }catch{Start-Sleep -Seconds 1}
  }
  throw 'Workspace, login or identity redirect failed verification over trusted HTTPS.'
 }finally{$client.Dispose()}
}
function Publish-Preview([string]$ExpectedSource){
 $mutex=[Threading.Mutex]::new($false,'Local\MedicuriaUiPreviewPublisher')
 $acquired=$false
 try{
  try{$acquired=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$acquired=$true}
  if(!$acquired){throw 'Another preview publisher is active; this attempt did not overlap it.'}
  $compose=Compose-Arguments
  $configBefore=[IO.File]::ReadAllBytes($tsconfig)
  Push-Location $RepositoryRoot
  try{
   Invoke-Checked 'node' @('--test','tests/platform_shell_layout.test.mjs','tests/unified_workspace_navigation.test.mjs','tests/unified_workspace_home.test.mjs','tests/m04_encounter_workspace_navigation.test.mjs','tests/m10_nurse_workspace_navigation.test.mjs','tests/m11_lab_workspace_navigation.test.mjs','tests/m13_pharmacy_workspace.test.mjs','tests/login_workspace_ui.test.mjs','tests/auth_navigation_recovery.test.mjs','tests/m05_to_m06_handoff.test.mjs','tests/m18_portal_navigation.test.mjs')
   Invoke-Checked 'npm.cmd' @('run','build','--workspace','packages/ux-core')
   Invoke-Checked 'npm.cmd' @('run','build','--workspace','apps/web','--','--webpack')
  }finally{Restore-GeneratedTsconfig $configBefore;Pop-Location}
  if((Source-Fingerprint) -ne $ExpectedSource){throw 'Source changed while building; this build was not published. Wait for stable edits.'}
  $idPath=Assert-Child (Join-Path $nextSource 'BUILD_ID') $RepositoryRoot
  $buildId=[IO.File]::ReadAllText($idPath).Trim()
  if($buildId -notmatch '^[A-Za-z0-9_-]{1,100}$'){throw 'Invalid Next build identifier.'}
  $snapshot=Assert-Child (Join-Path $buildRoot $buildId) $RunRoot
  if(Test-Path -LiteralPath $snapshot){throw 'A snapshot already exists for this build; it will not be overwritten.'}
  $staging=Assert-Child ($snapshot+'.staging-'+[guid]::NewGuid().ToString('N')) $RunRoot
  New-Item -ItemType Directory -Path $staging -Force|Out-Null
  & robocopy $nextSource $staging /E /XD (Join-Path $nextSource 'cache') /R:1 /W:1 /NFL /NDL /NJH /NJS /NP|Out-Null
  if($LASTEXITCODE -ge 8){throw 'Snapshot copy failed; the running preview was not changed.'}
  if([IO.File]::ReadAllText((Join-Path $staging 'BUILD_ID')).Trim() -ne $buildId -or [IO.File]::ReadAllText($idPath).Trim() -ne $buildId){throw 'Build changed during snapshot copy.'}
  New-Item -ItemType Directory -Path (Join-Path $staging 'cache') -Force|Out-Null
  Move-Item -LiteralPath $staging -Destination $snapshot
  $overlayBefore=[IO.File]::ReadAllBytes($OverlayFile)
  $overlay=[Text.Encoding]::UTF8.GetString($overlayBefore)|ConvertFrom-Json -AsHashtable
  $volumes=$overlay.services.web.volumes;$mountCount=0
  for($index=0;$index -lt $volumes.Count;$index++){
   $volume=$volumes[$index]
   if($volume -is [string]){
    if($volume -match '^(?<source>.+):(?<target>/app/apps/web/\.next)(?<options>:[^:]*)?$'){$option=if($Matches.ContainsKey('options')){$Matches['options']}else{''};$volumes[$index]=$snapshot.Replace('\','/')+':'+$Matches.target+$option;$mountCount++}
   }elseif($volume -is [Collections.IDictionary] -and $volume.target -eq '/app/apps/web/.next'){
    if($volume.type -ne 'bind'){throw 'Existing .next mount must be a bind mount.'};$volume.source=$snapshot.Replace('\','/');$mountCount++
   }
  }
  if($mountCount -ne 1){throw 'Exactly one existing web .next mount is required; no other overlay fields were changed.'}
  $backup=Assert-Child ($OverlayFile+'.backup-'+[guid]::NewGuid().ToString('N')) $RunRoot
  [IO.File]::WriteAllBytes($backup,$overlayBefore)
  $replacement=[Text.Encoding]::UTF8.GetBytes(($overlay|ConvertTo-Json -Depth 100)+"`n")
  if((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -ne (Hash-Bytes $overlayBefore)){throw 'Overlay changed concurrently; publication cancelled.'}
  try{
   [IO.File]::WriteAllBytes($OverlayFile,$replacement)
   Invoke-Checked 'docker' ($compose+@('up','-d','--no-deps','--no-build','web'))
   Verify-Preview
   Write-Host 'Verified local web preview publication. No other service was initialized or restarted.'
  }catch{
   $publishError=$_
   if((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -eq (Hash-Bytes $replacement)){
    [IO.File]::WriteAllBytes($OverlayFile,$overlayBefore)
    try{Invoke-Checked 'docker' ($compose+@('up','-d','--no-deps','--no-build','web'));Verify-Preview}catch{Write-Warning 'Previous web overlay restored, but rollback health needs coordinator review.'}
   }else{Write-Warning 'Overlay changed externally; backup retained and automatic overwrite refused.'}
   throw $publishError
  }
 }finally{if($acquired){$mutex.ReleaseMutex()};$mutex.Dispose()}
}
$lastSeen=Source-Fingerprint
$lastAttempt=$null
if(!$Watch -and !$SkipInitialPublish){Publish-Preview $lastSeen}
if($Watch){
 if($SkipInitialPublish){$lastAttempt=$lastSeen}
 $changedAt=[DateTime]::UtcNow
 $retryCount=0
 Write-Host 'Watching local UI source; stable edits wait20seconds before serialized checks/build/publication.'
 while($true){
  Start-Sleep -Seconds 2
  $fingerprint=Source-Fingerprint
  if($fingerprint -ne $lastSeen){$lastSeen=$fingerprint;$changedAt=[DateTime]::UtcNow;$retryCount=0}
  if($lastSeen -ne $lastAttempt -and ([DateTime]::UtcNow-$changedAt).TotalSeconds -ge 20){
   $lastAttempt=$lastSeen
   try{Publish-Preview $lastSeen}catch{
    Write-Warning ("Preview update stopped. "+$_.Exception.Message)
    if($retryCount -lt 1){
     $retryCount++
     $lastAttempt=$null
     $changedAt=[DateTime]::UtcNow
    }
   }
  }
 }
}
