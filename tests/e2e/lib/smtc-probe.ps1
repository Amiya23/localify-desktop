# Probe SMTC: laporkan posisi/durasi/artwork sesi Localify sebagai JSON satu baris.
# Dipakai tests/e2e/suites/smtc.cjs. Keluaran: {"ada":true,"pos":..,"dur":..,"art":..,"judul":".."}
Add-Type -AssemblyName System.Runtime.WindowsRuntime

[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime] | Out-Null

$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]

function Await($op, $type) {
  $task = $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait(8000) | Out-Null
  if ($task.IsFaulted) { throw $task.Exception.GetBaseException() }
  return $task.Result
}

$mgrType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]
$mgr = Await ($mgrType::RequestAsync()) $mgrType
$sessions = @($mgr.GetSessions())

$hasil = $null
foreach ($s in $sessions) {
  if ($s.SourceAppUserModelId -notlike '*localify*') { continue }
  $props = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
  $tl = $s.GetTimelineProperties()
  $hasil = [ordered]@{
    ada   = $true
    pos   = [math]::Round($tl.Position.TotalSeconds, 1)
    dur   = [math]::Round($tl.EndTime.TotalSeconds, 1)
    art   = ($null -ne $props.Thumbnail)
    judul = $props.Title
  }
  break
}

if ($null -eq $hasil) { $hasil = [ordered]@{ ada = $false } }
$hasil | ConvertTo-Json -Compress
