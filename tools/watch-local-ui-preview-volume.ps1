#requires -Version 7.0
<# Opt-in Docker-volume publication for the local synthetic preview.
   The standard desktop preview uses watch-local-ui-preview.ps1.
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
 [switch]$SkipInitialPublish,
 [string]$RepublishBuildId
)
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$script:dockerOutcomeUnknown=$false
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
$manifestRoot=Assert-Child (Join-Path $RunRoot 'preview-manifests') $RunRoot
$volumeHelper=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'preview-volume-helper.cjs'))
if(!(Test-Path -LiteralPath $volumeHelper -PathType Leaf) -or ((Get-Item -LiteralPath $volumeHelper).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Checked sibling volume helper is required.'}
if($RepublishBuildId -and ($Watch -or $SkipInitialPublish -or $RepublishBuildId -notmatch '^[A-Za-z0-9_-]{1,100}$')){throw 'RepublishBuildId is an explicit one-shot current-build operation.'}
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
function Compose-Arguments($State){
 # Read only Compose identity/path labels, never container environment or credentials.
 $project=$State.project
 if(!$project){throw 'Existing web container/Compose project is required.'}
 $fileLabel=$State.files
 if(!$fileLabel){throw 'Existing Compose configuration paths are required.'}
 $files=@($fileLabel.Split(',')|ForEach-Object{[IO.Path]::GetFullPath($_.Trim())})
 if($files -notcontains $OverlayFile){throw 'The selected overlay is not part of the existing web container project.'}
 $arguments=@('compose','--project-name',$project.Trim())
 $environmentFile=Assert-Child (Join-Path $RunRoot 'synthetic-local.env') $RunRoot
 if(!(Test-Path -LiteralPath $environmentFile -PathType Leaf)){throw 'Existing synthetic environment file is required; no replacement configuration is generated.'}
 $arguments+=@('--env-file',$environmentFile,'--profile','needs-governed-config')
 foreach($file in $files){if(!(Test-Path -LiteralPath $file -PathType Leaf)){throw 'An existing Compose file is unavailable.'};$arguments+=@('-f',$file)}
 return ,$arguments
}
function Docker-Executable{return 'docker'}
function Invoke-DockerBounded([string[]]$Arguments,[int]$TimeoutSeconds=120,[switch]$AllowMissingVolume,[switch]$ReadOnly){
 if(!$ReadOnly -and $script:dockerOutcomeUnknown){throw 'A Docker mutation has unknown outcome; further mutations require coordinator reconciliation.'}
 $info=[Diagnostics.ProcessStartInfo]::new((Docker-Executable))
 $info.UseShellExecute=$false;$info.CreateNoWindow=$true
 $info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
 foreach($argument in $Arguments){$info.ArgumentList.Add($argument)}
 $process=[Diagnostics.Process]::new();$process.StartInfo=$info
 try{
  if(!$process.Start()){throw 'Docker client could not start.'}
  $stdout=$process.StandardOutput.ReadToEndAsync();$stderr=$process.StandardError.ReadToEndAsync()
  if(!$process.WaitForExit($TimeoutSeconds*1000)){
   try{$process.Kill($true)}catch{}
   $exception=[TimeoutException]::new('Docker client deadline exceeded. No daemon outcome was assumed.')
   if(!$ReadOnly){$script:dockerOutcomeUnknown=$true;$exception.Data['MedicuriaDockerOutcomeUnknown']=$true}
   throw $exception
  }
  $text=$stdout.GetAwaiter().GetResult();$errorText=$stderr.GetAwaiter().GetResult()
  if($AllowMissingVolume -and $process.ExitCode -eq 1 -and $errorText -match '(?i)no such volume'){return $null}
  if($process.ExitCode -ne 0){throw ('Docker operation failed (exit '+$process.ExitCode+'); no success was assumed.')}
  return $text.Trim()
 }finally{$process.Dispose()}
}
function Read-Docker([string[]]$Arguments){
 for($attempt=0;$attempt -lt 2;$attempt++){
  try{return Invoke-DockerBounded $Arguments 60 -ReadOnly}
  catch [TimeoutException]{if($attempt -eq 1){throw};Start-Sleep -Seconds 2}
 }
}
function Get-PreviewState{
 # Project only safe metadata at the daemon; never fetch Config/environment then filter it.
 $format='{"id":{{json .Id}},"project":{{json (index .Config.Labels "com.docker.compose.project")}},"files":{{json (index .Config.Labels "com.docker.compose.project.config_files")}},"image":{{json .Image}},"user":{{json .Config.User}},"mounts":{{json .Mounts}}}'
 $state=(Read-Docker @('inspect','--format',$format,$WebContainer))|ConvertFrom-Json -AsHashtable
 if(!$state.id -or !$state.project -or !$state.files -or !$state.image){throw 'Existing preview metadata is incomplete.'}
 return $state
}
function Assert-VerificationReceipt([string]$Text,$Manifest){
 $receipt=$Text|ConvertFrom-Json -AsHashtable
 if(!$receipt -or $receipt.Count -ne 3 -or !$receipt.ContainsKey('buildId') -or !$receipt.ContainsKey('digest') -or !$receipt.ContainsKey('entries') -or $receipt.buildId -ne $Manifest.Data.buildId -or $receipt.digest -ne $Manifest.Data.digest -or $receipt.entries -ne $Manifest.Data.entries.Count){throw 'Linux verification receipt differs from the captured host manifest.'}
}
function Volume-Labels([string]$Name){
 if($Name -notmatch ('^medicuria-preview-'+[regex]::Escape($script:previewProject)+'-[a-f0-9]{12}-[a-f0-9]{32}$')){throw 'Unscoped snapshot volume refused.'}
 $format='{"driver":{{json .Driver}},"options":{{len .Options}},"kind":{{json (index .Labels "org.medicuria.preview.kind")}},"owner":{{json (index .Labels "org.medicuria.preview.owner")}},"root":{{json (index .Labels "org.medicuria.preview.run-root")}},"manifest":{{json (index .Labels "org.medicuria.preview.manifest")}},"publication":{{json (index .Labels "org.medicuria.preview.publication")}},"build":{{json (index .Labels "org.medicuria.preview.build")}}}'
 $meta=(Read-Docker @('volume','inspect','--format',$format,$Name))|ConvertFrom-Json -AsHashtable
 if($meta.driver -ne 'local' -or $meta.options -ne 0 -or $meta.kind -ne 'next-snapshot-v1' -or $meta.owner -ne $script:previewProject -or $meta.root -ne $script:runRootDigest -or $meta.manifest -notmatch '^[a-f0-9]{64}$' -or $meta.publication -notmatch '^[a-f0-9]{32}$' -or $meta.build -notmatch '^[A-Za-z0-9_-]{1,100}$'){throw 'Snapshot volume ownership/type/manifest label is invalid.'}
 return @{'org.medicuria.preview.kind'=$meta.kind;'org.medicuria.preview.owner'=$meta.owner;'org.medicuria.preview.run-root'=$meta.root;'org.medicuria.preview.manifest'=$meta.manifest;'org.medicuria.preview.publication'=$meta.publication;'org.medicuria.preview.build'=$meta.build}
}
function Verify-Volume([string]$Name,$Manifest){
 $receipt=Invoke-DockerBounded @('run','--rm','--pull','never','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','64','--memory','256m','--cpus','0.5','--user',$script:previewUser,'--mount',('type=volume,source='+$Name+',target=/snapshot,readonly,volume-nocopy'),'--mount',('type=bind,source='+$volumeHelper+',target=/helper.cjs,readonly'),'--mount',('type=bind,source='+$Manifest.Path+',target=/manifest.json,readonly'),'--entrypoint','node',$script:previewImage,'--max-old-space-size=128','/helper.cjs','verify','/snapshot','/manifest.json')
 Assert-VerificationReceipt $receipt $Manifest
}
function Current-Backing($Overlay,$State=$null){
 if(!$State){$State=Get-PreviewState}
 $actual=@($State.mounts|Where-Object{$_.Destination -eq '/app/apps/web/.next'})
 if($actual.Count -ne 1 -or $actual[0].RW){throw 'Exactly one read-only previous .next backing is required.'}
 $mount=Next-Mount $Overlay
 if($mount.Type -eq 'bind'){
  $snapshot=Assert-Child ([IO.Path]::GetFullPath($mount.Source)) $buildRoot
  if($actual[0].Type -ne 'bind' -or (Normalize-BindSource $actual[0].Source) -ne $snapshot){throw 'Previous bind does not match the inspected snapshot.'}
  $buildId=[IO.File]::ReadAllText((Join-Path $snapshot 'BUILD_ID')).Trim()
 }else{
  if(!$Overlay.ContainsKey('volumes') -or !$Overlay.volumes.ContainsKey($mount.Source)){throw 'Previous snapshot volume lacks an exact external declaration.'}
  $definition=$Overlay.volumes[$mount.Source]
  if($definition.external -ne $true -or !$definition.name){throw 'Previous snapshot volume must be explicitly external.'}
  $name=$definition.name;$labels=Volume-Labels $name
  if($actual[0].Type -ne 'volume' -or $actual[0].Name -ne $name){throw 'Previous volume is not currently mounted.'}
  $buildId=$labels['org.medicuria.preview.build'];$snapshot=Assert-Child (Join-Path $buildRoot $buildId) $RunRoot
 }
 if($buildId -notmatch '^[A-Za-z0-9_-]{1,100}$' -or $snapshot -ne (Join-Path $buildRoot $buildId)){throw 'Previous backing is not the exact immutable build snapshot.'}
 $manifest=Read-Manifest $snapshot $buildId
 if($mount.Type -eq 'volume'){
  if($labels['org.medicuria.preview.manifest'] -ne $manifest.Data.digest){throw 'Previous volume manifest differs from its host snapshot.'}
  Verify-Volume $name $manifest
 }
 return @{BuildId=$buildId;Manifest=$manifest}
}
function Verify-MountedBuild([string]$BuildId,[string]$VolumeName){
 $state=Get-PreviewState
 $mountedNext=@($state.mounts|Where-Object{$_.Destination -eq '/app/apps/web/.next'})
 if($state.image -ne $script:previewImage -or $mountedNext.Count -ne 1 -or $mountedNext[0].Type -ne 'volume' -or $mountedNext[0].Name -ne $VolumeName -or $mountedNext[0].RW){throw 'Published web does not use the exact read-only checked Linux volume/image.'}
 $labels=Volume-Labels $VolumeName
 if($labels['org.medicuria.preview.build'] -ne $BuildId){throw 'Published snapshot build label mismatch.'}
}

function Stage-Volume([string]$Snapshot,$Manifest){
 $publication=[guid]::NewGuid().ToString('N')
 $buildDigest=(Hash-Bytes ([Text.Encoding]::UTF8.GetBytes($Manifest.Data.buildId))).ToLowerInvariant().Substring(0,12)
 $name='medicuria-preview-'+$script:previewProject+'-'+$buildDigest+'-'+$publication
 $stageName=$name+'-stage';$created=$false;$stageCreated=$false
 try{
  $existing=Invoke-DockerBounded @('volume','inspect','--format','{{.Name}}',$name) 30 -AllowMissingVolume -ReadOnly
  if($existing){throw 'Snapshot volume name already exists; collision refused.'}
  Invoke-DockerBounded @('volume','create','--driver','local','--label','org.medicuria.preview.kind=next-snapshot-v1','--label',('org.medicuria.preview.owner='+$script:previewProject),'--label',('org.medicuria.preview.run-root='+$script:runRootDigest),'--label',('org.medicuria.preview.build='+$Manifest.Data.buildId),'--label',('org.medicuria.preview.manifest='+$Manifest.Data.digest),'--label',('org.medicuria.preview.publication='+$publication),$name)|Out-Null
  $labels=Volume-Labels $name
  if($labels['org.medicuria.preview.publication'] -ne $publication -or $labels['org.medicuria.preview.manifest'] -ne $Manifest.Data.digest -or $labels['org.medicuria.preview.build'] -ne $Manifest.Data.buildId){throw 'Publication volume ownership/content-label collision; existing data was not touched.'}
  $created=$true
  Invoke-DockerBounded @('run','--rm','--pull','never','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','32','--memory','64m','--user','0:0','--mount',('type=volume,source='+$name+',target=/snapshot,readonly,volume-nocopy'),'--entrypoint','node',$script:previewImage,'-e',"if(require('fs').readdirSync('/snapshot').length)throw Error('New snapshot volume is not empty')") 30|Out-Null
  # Docker's normal host archive stream reads the Windows tree once. No bulk Windows bind is mounted in Linux.
  Invoke-DockerBounded @('create','--name',$stageName,'--pull','never','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--pids-limit','64','--memory','256m','--cpus','0.5','--user','0:0','--label','org.medicuria.preview.kind=next-staging-v1','--label',('org.medicuria.preview.owner='+$script:previewProject),'--label',('org.medicuria.preview.publication='+$publication),'--mount',('type=volume,source='+$name+',target=/snapshot,volume-nocopy'),'--mount',('type=bind,source='+$volumeHelper+',target=/helper.cjs,readonly'),'--mount',('type=bind,source='+$Manifest.Path+',target=/manifest.json,readonly'),'--entrypoint','node',$script:previewImage,'--max-old-space-size=128','/helper.cjs','verify-seal','/snapshot','/manifest.json')|Out-Null
  $stageLabels=(Read-Docker @('inspect','--format','{{json .Config.Labels}}',$stageName))|ConvertFrom-Json -AsHashtable
  if($stageLabels['org.medicuria.preview.owner'] -ne $script:previewProject -or $stageLabels['org.medicuria.preview.publication'] -ne $publication){throw 'Staging container ownership collision.'}
  $stageCreated=$true
  Invoke-DockerBounded @('cp',($Snapshot.Replace('\','/')+'/.'),($stageName+':/snapshot/')) 600|Out-Null
  Invoke-Checked 'node' @($volumeHelper,'verify',$Snapshot,$Manifest.Path)|Out-Null
  $sealReceipt=Invoke-DockerBounded @('start','--attach',$stageName) 180
  Assert-VerificationReceipt $sealReceipt $Manifest
  if((Read-Docker @('inspect','--format','{{.State.ExitCode}}',$stageName)) -ne '0'){throw 'Linux snapshot manifest verification failed.'}
  Verify-Volume $name $Manifest
  return @{Name=$name;Key=('medicuria_preview_next_'+$publication);Publication=$publication}
 }catch{
  $stageError=$_
  if($stageCreated -and !$script:dockerOutcomeUnknown){try{Invoke-DockerBounded @('rm','--force',$stageName)|Out-Null;$stageCreated=$false}catch{Write-Warning 'Owned staging container retained; cleanup deadline expired.'}}
  if($created -and !$script:dockerOutcomeUnknown){try{Remove-UnusedOwnedVolume $name $publication}catch{Write-Warning 'Failed staging volume retained because safe cleanup could not be established.'}}
  if($script:dockerOutcomeUnknown){Write-Warning ('Unknown Docker outcome; retain volume '+$name+' and staging container '+$stageName+' for read-only coordinator reconciliation.')}
  throw $stageError
 }finally{
  if($stageCreated -and !$script:dockerOutcomeUnknown){try{Invoke-DockerBounded @('rm','--force',$stageName)|Out-Null}catch{Write-Warning 'Owned staging container retained for coordinator cleanup.'}}
 }
}

function Read-Manifest([string]$Root,[string]$BuildId){
 New-Item -ItemType Directory -Path $manifestRoot -Force|Out-Null
 $file=Assert-Child (Join-Path $manifestRoot ($BuildId+'.'+[guid]::NewGuid().ToString('N')+'.json')) $RunRoot
 Invoke-Checked 'node' @($volumeHelper,'manifest',$Root,$file)|Out-Null
 $manifest=[IO.File]::ReadAllText($file)|ConvertFrom-Json -AsHashtable
 if($manifest.buildId -ne $BuildId -or $manifest.digest -notmatch '^[a-f0-9]{64}$'){throw 'Snapshot manifest does not identify the selected build.'}
 return @{Path=$file;Data=$manifest}
}
function Remove-UnusedOwnedVolume([string]$Name,[string]$Publication){
 $labels=Volume-Labels $Name
 if($labels['org.medicuria.preview.publication'] -ne $Publication){throw 'Unowned publication volume cleanup refused.'}
 $users=Read-Docker @('ps','-aq','--filter',('volume='+$Name))
 if($users){Write-Warning 'New snapshot volume remains referenced; it was retained for coordinator review.';return}
 Invoke-DockerBounded @('volume','rm',$Name)|Out-Null
}
function Next-Mount($Overlay){
 $found=@()
 for($i=0;$i -lt $Overlay.services.web.volumes.Count;$i++){
  $entry=$Overlay.services.web.volumes[$i]
  if($entry -is [string]){
   if($entry -match '^(?<source>.+):/app/apps/web/\.next(?::[^:]*)?$'){$found+=@{Index=$i;Source=$Matches.source;Type=$(if($Matches.source -match '^[A-Za-z]:[\\/]'){'bind'}else{'volume'})}}
  }elseif($entry -is [Collections.IDictionary] -and $entry.target -eq '/app/apps/web/.next'){
   if($entry.type -notin @('bind','volume') -or ($entry.ContainsKey('volume') -and $entry.volume.ContainsKey('subpath'))){throw 'Unsupported .next mount type/subpath.'}
   $found+=@{Index=$i;Source=$entry.source;Type=$entry.type}
  }
 }
 if($found.Count -ne 1){throw 'Exactly one existing .next mount is required.'}
 return $found[0]
}
function Normalize-BindSource([string]$Source){
 $value=$Source.Replace('\','/')
 if($value -match '^/(?:run/desktop/mnt/host|host_mnt)/(?<drive>[A-Za-z])/(?<rest>.*)$'){$value=$Matches.drive+':/'+$Matches.rest}
 if($value -notmatch '^[A-Za-z]:/'){throw 'Existing Windows bind path representation is not recognized.'}
 return [IO.Path]::GetFullPath($value)
}
function Apply-VolumeOverlay($Overlay,$Volume){
 $mount=Next-Mount $Overlay
 if(!$Overlay.ContainsKey('volumes')){$Overlay.volumes=@{}}
 if($Overlay.volumes.ContainsKey($Volume.Key)){throw 'External volume declaration collision.'}
 $Overlay.volumes[$Volume.Key]=@{external=$true;name=$Volume.Name}
 $Overlay.services.web.volumes[$mount.Index]=@{type='volume';source=$Volume.Key;target='/app/apps/web/.next';read_only=$true;volume=@{nocopy=$true}}
}
function Write-OverlayAtomic([byte[]]$Bytes){
 $temporary=Assert-Child ($OverlayFile+'.pending-'+[guid]::NewGuid().ToString('N')) $RunRoot
 try{[IO.File]::WriteAllBytes($temporary,$Bytes);[IO.File]::Move($temporary,$OverlayFile,$true)}finally{if(Test-Path -LiteralPath $temporary){Remove-Item -LiteralPath $temporary -Force}}
}
function Verify-PublicAssets($Client,$Manifest){
 foreach($extension in @('.js','.css')){
  $files=@($Manifest.entries|Where-Object{$_.type -eq 'file' -and $_.path.StartsWith('static/') -and $_.path.EndsWith($extension)}|Sort-Object path)
  if(!$files.Count){throw 'Checked snapshot has no representative public JavaScript/CSS.'}
  $samples=@($files[0],$files[-1])|Sort-Object path -Unique
  foreach($file in $samples){
   $segments=@($file.path.Split('/')|ForEach-Object{[uri]::EscapeDataString($_)})
   $uri=[uri]::new($PreviewUri,('/_next/'+($segments -join '/')))
   $response=$Client.GetAsync($uri).GetAwaiter().GetResult()
   try{
    if([int]$response.StatusCode -ne 200){throw 'Public asset did not return200.'}
    $mime=$response.Content.Headers.ContentType.MediaType
    if(($extension -eq '.css' -and $mime -ne 'text/css') -or ($extension -eq '.js' -and $mime -notin @('application/javascript','text/javascript','application/ecmascript','text/ecmascript'))){throw 'Public asset content type mismatch.'}
    $bytes=$response.Content.ReadAsByteArrayAsync().GetAwaiter().GetResult()
    if($bytes.Length -ne $file.size -or (Hash-Bytes $bytes).ToLowerInvariant() -ne $file.sha256){throw 'Public asset content hash mismatch.'}
   }finally{$response.Dispose()}
  }
 }
}
function Verify-Preview($Manifest){
 $handler=[Net.Http.HttpClientHandler]::new()
 $handler.AllowAutoRedirect=$false
 $handler.UseCookies=$false
 $handler.AutomaticDecompression=[Net.DecompressionMethods]::All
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
    Verify-PublicAssets $client $Manifest
    return
   }catch{Start-Sleep -Seconds 1}
  }
  throw 'Workspace, login or identity redirect failed verification over trusted HTTPS.'
 }finally{$client.Dispose()}
}
function Publish-Preview([string]$ExpectedSource){
 $mutex=[Threading.Mutex]::new($false,'Local\MedicuriaUiPreviewPublisher')
 $acquired=$false;$nextVolume=$null
 try{
  try{$acquired=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$acquired=$true}
  if(!$acquired){throw 'Another preview publisher is active; this attempt did not overlap it.'}
  if($script:dockerOutcomeUnknown){throw 'Unreconciled Docker mutation; publication is fenced.'}
  $state=Get-PreviewState
  $compose=Compose-Arguments $state
  $script:previewProject=$state.project.Trim()
  if($script:previewProject -notmatch '^[a-z0-9][a-z0-9_-]{0,62}$'){throw 'Compose project cannot be safely scoped.'}
  $script:previewImage=$state.image
  if($script:previewImage -notmatch '^sha256:[a-f0-9]{64}$'){throw 'The existing local image is required.'}
  $script:previewUser=$state.user
  if(!$script:previewUser){$script:previewUser='0:0'}
  $script:runRootDigest=(Hash-Bytes ([Text.Encoding]::UTF8.GetBytes($RunRoot.ToLowerInvariant()))).ToLowerInvariant()
  $overlayBefore=[IO.File]::ReadAllBytes($OverlayFile)
  $overlay=[Text.Encoding]::UTF8.GetString($overlayBefore).TrimStart([char]0xFEFF)|ConvertFrom-Json -AsHashtable
  $previous=Current-Backing $overlay $state
  $configBefore=[IO.File]::ReadAllBytes($tsconfig)
  Push-Location $RepositoryRoot
  try{
   Invoke-Checked 'node' @('--test','tests/platform_shell_layout.test.mjs','tests/unified_workspace_navigation.test.mjs','tests/unified_workspace_home.test.mjs','tests/m04_encounter_workspace_navigation.test.mjs','tests/m10_nurse_workspace_navigation.test.mjs','tests/m11_lab_workspace_navigation.test.mjs','tests/m13_pharmacy_workspace.test.mjs','tests/login_workspace_ui.test.mjs','tests/auth_navigation_recovery.test.mjs','tests/m05_to_m06_handoff.test.mjs','tests/m18_portal_navigation.test.mjs')
   if(!$RepublishBuildId){
    Invoke-Checked 'npm.cmd' @('run','build','--workspace','packages/ux-core')
    Invoke-Checked 'npm.cmd' @('run','build','--workspace','apps/web','--','--webpack')
   }
  }finally{Restore-GeneratedTsconfig $configBefore;Pop-Location}
  if((Source-Fingerprint) -ne $ExpectedSource){throw 'Source changed while building/checking; nothing was published.'}
  if($RepublishBuildId){
   if($RepublishBuildId -ne $previous.BuildId){throw 'No-build republishing is limited to the currently running checked build.'}
   $buildId=$RepublishBuildId
   $snapshot=Assert-Child (Join-Path $buildRoot $buildId) $RunRoot
   $manifest=Read-Manifest $snapshot $buildId
  }else{
   $idPath=Assert-Child (Join-Path $nextSource 'BUILD_ID') $RepositoryRoot
   $buildId=[IO.File]::ReadAllText($idPath).Trim()
   if($buildId -notmatch '^[A-Za-z0-9_-]{1,100}$'){throw 'Invalid Next build identifier.'}
   $snapshot=Assert-Child (Join-Path $buildRoot $buildId) $RunRoot
   if(Test-Path -LiteralPath $snapshot){throw 'A snapshot already exists for this build; it will not be overwritten.'}
   New-Item -ItemType Directory -Path $buildRoot -Force|Out-Null
   New-Item -ItemType Directory -Path $manifestRoot -Force|Out-Null
   $staging=Assert-Child ($snapshot+'.staging-'+[guid]::NewGuid().ToString('N')) $RunRoot
   $manifestFile=Assert-Child (Join-Path $manifestRoot ($buildId+'.'+[guid]::NewGuid().ToString('N')+'.json')) $RunRoot
   Invoke-Checked 'node' @($volumeHelper,'clone',$nextSource,$staging,$manifestFile)|Out-Null
   if([IO.File]::ReadAllText((Join-Path $staging 'BUILD_ID')).Trim() -ne $buildId -or [IO.File]::ReadAllText($idPath).Trim() -ne $buildId){throw 'Build changed during checked snapshot copy.'}
   Move-Item -LiteralPath $staging -Destination $snapshot
   $manifest=@{Path=$manifestFile;Data=([IO.File]::ReadAllText($manifestFile)|ConvertFrom-Json -AsHashtable)}
  }
  $nextVolume=Stage-Volume $snapshot $manifest
  if((Source-Fingerprint) -ne $ExpectedSource){throw 'Source changed while staging; nothing was published.'}
  Apply-VolumeOverlay $overlay $nextVolume
  $backup=Assert-Child ($OverlayFile+'.backup-'+[guid]::NewGuid().ToString('N')) $RunRoot
  [IO.File]::WriteAllBytes($backup,$overlayBefore)
  $replacement=[Text.Encoding]::UTF8.GetBytes(($overlay|ConvertTo-Json -Depth 100)+"`n")
  if((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -ne (Hash-Bytes $overlayBefore)){throw 'Overlay changed concurrently; publication cancelled.'}
  try{
   Write-OverlayAtomic $replacement
   Invoke-DockerBounded ($compose+@('up','-d','--no-deps','--no-build','web'))
   Verify-MountedBuild $buildId $nextVolume.Name
   Verify-Preview $manifest.Data
   Write-Host 'Verified local web preview publication from its checked Linux volume. No other service was initialized or restarted.'
  }catch{
   $publishError=$_
   $currentHash=Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))
   if($currentHash -eq (Hash-Bytes $replacement)){
    Write-OverlayAtomic $overlayBefore
    if($script:dockerOutcomeUnknown){Write-Warning 'Exact overlay bytes restored; daemon outcome unknown, no automatic Docker rollback/retry.';throw $publishError}
    try{
     Invoke-DockerBounded ($compose+@('up','-d','--no-deps','--no-build','web'))
     $restored=Current-Backing ([Text.Encoding]::UTF8.GetString($overlayBefore).TrimStart([char]0xFEFF)|ConvertFrom-Json -AsHashtable)
     if($restored.BuildId -ne $previous.BuildId){throw 'Rollback build differs from prior checked build.'}
     Verify-Preview $previous.Manifest.Data
    }catch{Write-Warning 'Exact prior overlay restored, but rollback health needs coordinator review.'}
   }elseif($currentHash -ne (Hash-Bytes $overlayBefore)){Write-Warning 'Overlay changed externally; backup retained and automatic overwrite refused.'}
   throw $publishError
  }
 }catch{
  if($nextVolume -and !$script:dockerOutcomeUnknown){try{Remove-UnusedOwnedVolume $nextVolume.Name $nextVolume.Publication}catch{Write-Warning 'New snapshot volume retained because safe cleanup could not be established.'}}
  throw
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
    if($script:dockerOutcomeUnknown){throw 'Watcher stopped: read-only coordinator reconciliation is required after an unknown Docker mutation.'}
    if($retryCount -lt 1){
     $retryCount++
     $lastAttempt=$null
     $changedAt=[DateTime]::UtcNow
    }
   }
  }
 }
}
