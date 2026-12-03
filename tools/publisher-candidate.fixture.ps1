# Pure private fixtures. Does not dot-source the publisher entry point or execute Docker/services.
$ErrorActionPreference='Stop';Set-StrictMode -Version Latest
$folder=$PSScriptRoot;$candidate=Join-Path $folder 'watch-local-ui-preview-volume.ps1'
$tokens=$null;$errors=$null;$ast=[Management.Automation.Language.Parser]::ParseFile($candidate,[ref]$tokens,[ref]$errors)
if($errors.Count){throw 'Candidate PowerShell parse failure'}
$testMutex='Local\MedicuriaPreviewFixture'+[guid]::NewGuid().ToString('N')
foreach($definition in $ast.FindAll({param($node)$node -is [Management.Automation.Language.FunctionDefinitionAst]},$true)){
 Invoke-Expression ($definition.Extent.Text.Replace('Local\MedicuriaUiPreviewPublisher',$testMutex))
}
$fixture=Join-Path $folder ('ps-fixtures-'+[guid]::NewGuid().ToString('N'));New-Item -ItemType Directory -Path $fixture|Out-Null
$RunRoot=$fixture;$RepositoryRoot=$fixture;$buildRoot=Join-Path $fixture 'preview-builds';$manifestRoot=Join-Path $fixture 'preview-manifests';$nextSource=Join-Path $fixture '.next';$tsconfig=Join-Path $fixture 'tsconfig.json';$OverlayFile=Join-Path $fixture 'overlay.json';$volumeHelper=Join-Path $folder 'preview-volume-helper.cjs';$WebContainer='fixture-web';$PreviewUri=[uri]'https://fixture.invalid/workforce';$watchRoots=@();$RepublishBuildId='Fz_fixture'
New-Item -ItemType Directory -Path $buildRoot|Out-Null;[IO.File]::WriteAllText($tsconfig,'{"compilerOptions":{"jsx":"preserve"},"include":[]}')
$script:pass=0
$script:dockerOutcomeUnknown=$false
function Check([bool]$Value,[string]$Label){if(!$Value){throw ('FAIL '+$Label)};$script:pass++;Write-Host ('PASS '+$Label)}
function Rejected([scriptblock]$Action){try{$null=&$Action;return $false}catch{return $true}}
function Base-Overlay{
 return @{services=@{web=@{image='unchanged-image';environment=@{UNCHANGED='yes'};volumes=@(@{type='bind';source=(Join-Path $buildRoot 'Fz_fixture');target='/app/apps/web/.next';read_only=$true},@{type='volume';source='unrelated';target='/other'})};clinical=@{image='untouched';volumes=@('unchanged')}};volumes=@{unrelated=@{external=$true;name='existing-other'}}}
}
try{
 $base=Base-Overlay;$before=($base|ConvertTo-Json -Depth 100 -Compress);$volume=@{Name='new-owned-volume';Key='new_preview';Publication='nonce'};Apply-VolumeOverlay $base $volume
 Check ($base.services.web.volumes[0].type -eq 'volume' -and $base.services.web.volumes[0].read_only -and $base.volumes.new_preview.external) 'only .next becomes an exact external read-only volume'
 $base.services.web.volumes[0]=(Base-Overlay).services.web.volumes[0];$base.volumes.Remove('new_preview')
 Check (($base|ConvertTo-Json -Depth 100 -Compress) -eq $before) 'all other service/environment/mount/volume data retained'
 $base=Base-Overlay;$base.volumes.new_preview=@{external=$true;name='existing-collision'}
 Check (Rejected {Apply-VolumeOverlay $base $volume}) 'external declaration collision refused'
 $base=Base-Overlay;$base.services.web.volumes+=@{type='bind';source='other';target='/app/apps/web/.next'}
 Check (Rejected {Apply-VolumeOverlay $base $volume}) 'multiple .next mounts refused'
 $base=Base-Overlay;$base.services.web.volumes[0]='prior-owned:/app/apps/web/.next:ro'
 Check ((Next-Mount $base).Type -eq 'volume') 'prior volume syntax recognized for ownership validation'
 Check ((Normalize-BindSource '/run/desktop/mnt/host/c/fixture/build') -eq [IO.Path]::GetFullPath('C:/fixture/build')) 'known Docker Desktop Windows bind representation normalized'
 Check (Rejected {Normalize-BindSource '/unrecognized/linux/path'}) 'unknown bind encoding fails closed'
 $raw=[byte[]](0xEF,0xBB,0xBF)+[Text.Encoding]::UTF8.GetBytes("{`"preserve`":true}`r`n")
 Write-OverlayAtomic $raw
 Check ((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -eq (Hash-Bytes $raw)) 'atomic writer preserves supplied bytes exactly'

 $script:assetMode='good';$script:assetCalls=0
 $assetClient=[pscustomobject]@{}
 $assetClient|Add-Member -MemberType ScriptMethod -Name GetAsync -Value {
  param([uri]$Uri)
  $script:assetCalls++
  $code=if($script:assetMode -eq 'status'){[Net.HttpStatusCode]::InternalServerError}else{[Net.HttpStatusCode]::OK}
  $response=[Net.Http.HttpResponseMessage]::new($code)
  $content=if($script:assetMode -eq 'hash'){'xyz'}else{'abc'}
  $response.Content=[Net.Http.ByteArrayContent]::new([Text.Encoding]::UTF8.GetBytes($content))
  $mime=if($script:assetMode -eq 'mime'){'application/json'}elseif($Uri.AbsolutePath.EndsWith('.js')){'application/javascript'}else{'text/css'}
  $response.Content.Headers.ContentType=[Net.Http.Headers.MediaTypeHeaderValue]::new($mime)
  return [Threading.Tasks.Task]::FromResult($response)
 }
 $assetHash=(Hash-Bytes ([Text.Encoding]::UTF8.GetBytes('abc'))).ToLowerInvariant()
 $assetManifest=@{entries=@(@{path='static/a.js';type='file';size=3;sha256=$assetHash},@{path='static/a.css';type='file';size=3;sha256=$assetHash})}
 Verify-PublicAssets $assetClient $assetManifest
 Check ($script:assetCalls -eq 2) 'representative JavaScript and CSS bytes/types/hash checked'
 foreach($mode in @('status','hash','mime')){$script:assetMode=$mode;Check (Rejected {Verify-PublicAssets $assetClient $assetManifest}) ('public asset '+$mode+' mismatch fails verification')}
 # Publication dependencies below are pure local mocks. No Docker command or external process can run.
 $expected=@{Data=@{buildId='Fz_fixture';digest=('b'*64);entries=@('one','two')}}
 $receipt=@{buildId='Fz_fixture';digest=('b'*64);entries=2}
 Assert-VerificationReceipt ($receipt|ConvertTo-Json) $expected
 foreach($field in 'digest','buildId','entries'){
  $wrong=$receipt.Clone();$wrong[$field]=if($field -eq 'entries'){1}else{'different'}
  Check (Rejected {Assert-VerificationReceipt ($wrong|ConvertTo-Json) $expected}) ('rejects mismatched Linux receipt '+$field)
 }
 $writable=@{mounts=@(@{Destination='/app/apps/web/.next';RW=$true})}
 Check (Rejected {Current-Backing (Base-Overlay) $writable}) 'writable previous snapshot is refused'
 $script:Calls=[Collections.Generic.List[string]]::new();$script:FailHealth=$false;$script:FailStage=$false;$script:PreviewChecks=0
 function Compose-Arguments{return ,@('compose','--project-name','fixture-project','-f',$OverlayFile)}
 function Get-PreviewState{return @{project='fixture-project';image=('sha256:'+('a'*64));user='10001:10001'}}
 function Current-Backing($Overlay){return @{BuildId='Fz_fixture';Manifest=@{Data=@{buildId='Fz_fixture';digest=('b'*64);entries=@()}}}}
 function Source-Fingerprint{return 'stable'}
 function Invoke-Checked([string]$Command,[string[]]$Arguments){$script:Calls.Add($Command+' '+($Arguments -join ' '))}
 function Read-Manifest([string]$Root,[string]$BuildId){return @{Path='fixture-manifest';Data=@{buildId=$BuildId;digest=('b'*64);entries=@()}}}
 function Stage-Volume([string]$Snapshot,$Manifest){if($script:FailStage){throw 'injected partial-copy mismatch'};return @{Name='owned-fixture-volume';Key='new_preview';Publication='fixture-nonce'}}
 function Invoke-DockerBounded([string[]]$Arguments,[int]$TimeoutSeconds=120){$script:Calls.Add('docker '+($Arguments -join ' '));return ''}
 function Verify-MountedBuild([string]$BuildId,[string]$VolumeName){$script:Calls.Add('verified-mount '+$BuildId)}
 function Verify-Preview($Manifest){$script:PreviewChecks++;if($script:FailHealth -and $script:PreviewChecks -eq 1){throw 'injected public asset500'}}
 function Remove-UnusedOwnedVolume([string]$Name,[string]$Publication){$script:Calls.Add('cleanup-owned '+$Name)}
 $raw=[Text.Encoding]::UTF8.GetBytes(((Base-Overlay)|ConvertTo-Json -Depth 100)+"`r`n")
 [IO.File]::WriteAllBytes($OverlayFile,$raw);Publish-Preview 'stable';$installed=[IO.File]::ReadAllText($OverlayFile)|ConvertFrom-Json -AsHashtable
 Check ($installed.services.web.volumes[0].type -eq 'volume' -and $script:PreviewChecks -eq 1) 'current-build republish stages volume without compiling new product'
 Check (@($script:Calls|Where-Object{$_.StartsWith('npm.cmd')}).Count -eq 0 -and @($script:Calls|Where-Object{$_.StartsWith('node --test')}).Count -eq 1) 'republish retains Node contract gate and skips only rebuild'
 Check (@($script:Calls|Where-Object{$_.StartsWith('docker ') -and $_ -notmatch 'up -d --no-deps --no-build web$'}).Count -eq 0) 'publisher swap targets only web'
 $script:FailHealth=$true;$script:PreviewChecks=0;$script:Calls.Clear();[IO.File]::WriteAllBytes($OverlayFile,$raw)
 Check (Rejected {Publish-Preview 'stable'}) 'asset verification failure is not reported as publication success'
 Check ((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -eq (Hash-Bytes $raw)) 'verification failure restores exact previous overlay bytes'
 Check ($script:PreviewChecks -eq 2 -and @($script:Calls|Where-Object{$_ -match 'up -d --no-deps --no-build web$'}).Count -eq 2) 'bounded failure path attempts prior web rollback and checks its preview'
 $bomRaw=[byte[]](0xEF,0xBB,0xBF)+$raw;$script:FailHealth=$true;$script:PreviewChecks=0;[IO.File]::WriteAllBytes($OverlayFile,$bomRaw)
 Check (Rejected {Publish-Preview 'stable'}) 'BOM-bearing prior overlay can enter checked rollback'
 Check ((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -eq (Hash-Bytes $bomRaw)) 'rollback preserves original BOM and line endings byte-for-byte'
 $script:FailStage=$true;$script:FailHealth=$false;$script:PreviewChecks=0;$script:Calls.Clear();[IO.File]::WriteAllBytes($OverlayFile,$raw)
 Check (Rejected {Publish-Preview 'stable'}) 'partial staging fails before overlay change'
 Check ((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -eq (Hash-Bytes $raw) -and @($script:Calls|Where-Object{$_.StartsWith('docker ')}).Count -eq 0) 'staging failure leaves live configuration byte-identical and does not swap web'
 $script:FailStage=$false;$script:Calls.Clear()
 function Invoke-DockerBounded([string[]]$Arguments,[int]$TimeoutSeconds=120){
  $script:Calls.Add('docker '+($Arguments -join ' '));$script:dockerOutcomeUnknown=$true
  throw [TimeoutException]::new('simulated unknown mutation outcome')
 }
 Check (Rejected {Publish-Preview 'stable'}) 'uncertain web swap stops publication'
 Check ((Hash-Bytes ([IO.File]::ReadAllBytes($OverlayFile))) -eq (Hash-Bytes $raw)) 'uncertain mutation restores the previous overlay bytes'
 Check (Rejected {Publish-Preview 'stable'}) 'subsequent publication stays fenced'
 Check (@($script:Calls|Where-Object{$_.StartsWith('docker ')}).Count -eq 1 -and @($script:Calls|Where-Object{$_.StartsWith('cleanup-owned ')}).Count -eq 0) 'uncertain daemon outcome does not cause a second swap or cleanup'
 Write-Host ('FIXTURE_GROUPS='+$script:pass)
}finally{
 $resolved=[IO.Path]::GetFullPath($fixture);if(!$resolved.StartsWith([IO.Path]::GetFullPath($folder)+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe fixture cleanup'}
 Remove-Item -LiteralPath $resolved -Recurse -Force
}
