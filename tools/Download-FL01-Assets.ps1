# FL-01 Factory Game - asset downloader (Windows PowerShell 5.1+)
# Downloads every CC0 asset the game needs from the official Poly Haven and ambientCG APIs
# into D:\Facilities project\game assets  (skips files that are already there, so it is safe to run again)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # makes downloads much faster in Windows PowerShell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root = 'D:\Facilities project\game assets'
$Headers = @{ 'User-Agent' = 'FL01-Factory-Game-Downloader/1.0 (student project, E-JUST)' }

# ------------------------------------------------------------------ what to download
$Hdris = @(
  @{ id = 'hausdorf_clear_sky';    res = '2k'; use = 'outdoor sky and lighting' },
  @{ id = 'autumn_field_puresky';  res = '2k'; use = 'alternative sky' },
  @{ id = 'abandoned_workshop';    res = '2k'; use = 'indoor reflections' }
)
$Textures = @(
  @{ id = 'concrete_floor_painted'; use = 'factory floor' },
  @{ id = 'concrete_floor_02';      use = 'stores floor' },
  @{ id = 'anti_slip_concrete';     use = 'marked floor areas' },
  @{ id = 'asphalt_02';             use = 'roads and parking' },
  @{ id = 'concrete_pavers';        use = 'pavements and plaza' },
  @{ id = 'corrugated_iron_02';     use = 'roof and cladding' },
  @{ id = 'factory_wall';           use = 'building exterior' },
  @{ id = 'painted_metal_shutter';  use = 'dock doors' },
  @{ id = 'metal_plate';            use = 'machine steel' },
  @{ id = 'blue_metal_plate';       use = 'painted machine bodies' }
)
$TextureMaps = @('Diffuse', 'nor_gl', 'Rough', 'AO', 'arm', 'Metal')   # whichever of these exist
$Models = @('Barrel_01', 'Shelf_01', 'Drill_01', 'adjustable_wrench', 'bench_vice_01', 'SchoolChair_01')
$AmbientCG = @(
  @{ q = 'cardboard';    n = 2; use = 'packing cartons' },
  @{ q = 'plastic';      n = 2; use = 'flashlight parts and totes' },
  @{ q = 'planks';       n = 1; use = 'pallets' },
  @{ q = 'painted+metal'; n = 2; use = 'racks and machine bodies' },
  @{ q = 'grass';        n = 1; use = 'lawns' }
)

# ------------------------------------------------------------------ helpers
$Done = New-Object System.Collections.ArrayList
$Failed = New-Object System.Collections.ArrayList
function Save-File($Url, $Dest) {
  if (Test-Path $Dest) { Write-Host "   = already there: $(Split-Path $Dest -Leaf)" -ForegroundColor DarkGray; return }
  New-Item -ItemType Directory -Force -Path (Split-Path $Dest) | Out-Null
  Invoke-WebRequest -Uri $Url -OutFile $Dest -Headers $Headers -UseBasicParsing
  Write-Host "   + $(Split-Path $Dest -Leaf)" -ForegroundColor Green
}
function Get-PH($Id) { Invoke-RestMethod -Uri "https://api.polyhaven.com/files/$Id" -Headers $Headers }
function Step($Title) { Write-Host ""; Write-Host "== $Title" -ForegroundColor Cyan }

Write-Host "FL-01 Factory Game - asset downloader" -ForegroundColor Yellow
Write-Host "Saving to: $Root"
New-Item -ItemType Directory -Force -Path $Root | Out-Null

# ------------------------------------------------------------------ Poly Haven HDRIs
Step "Poly Haven skies (HDR)"
foreach ($h in $Hdris) {
  try {
    Write-Host " - $($h.id)  ($($h.use))"
    $f = Get-PH $h.id
    Save-File $f.hdri.($h.res).hdr.url (Join-Path $Root "polyhaven\hdri\$($h.id)_$($h.res).hdr")
    [void]$Done.Add("hdri/$($h.id)")
  } catch { Write-Host "   ! failed: $($_.Exception.Message)" -ForegroundColor Red; [void]$Failed.Add("hdri/$($h.id)") }
}

# ------------------------------------------------------------------ Poly Haven textures (1K JPG)
Step "Poly Haven textures (1K JPG)"
foreach ($t in $Textures) {
  try {
    Write-Host " - $($t.id)  ($($t.use))"
    $f = Get-PH $t.id
    $got = 0
    foreach ($m in $TextureMaps) {
      $map = $f.$m
      if ($null -eq $map) { continue }
      $file = $map.'1k'.jpg
      if ($null -eq $file) { $file = $map.'1k'.png }
      if ($null -eq $file) { continue }
      $ext = [IO.Path]::GetExtension(([Uri]$file.url).AbsolutePath)
      Save-File $file.url (Join-Path $Root "polyhaven\textures\$($t.id)\$($t.id)_$($m)_1k$ext")
      $got++
    }
    if ($got -eq 0) { throw "no 1K maps found" }
    [void]$Done.Add("texture/$($t.id)")
  } catch { Write-Host "   ! failed: $($_.Exception.Message)" -ForegroundColor Red; [void]$Failed.Add("texture/$($t.id)") }
}

# ------------------------------------------------------------------ Poly Haven models (glTF 1K)
Step "Poly Haven models (glTF, 1K textures)"
foreach ($id in $Models) {
  try {
    Write-Host " - $id"
    $f = Get-PH $id
    $g = $f.gltf.'1k'.gltf
    if ($null -eq $g) { throw "no 1K glTF" }
    $dir = Join-Path $Root "polyhaven\models\$id"
    Save-File $g.url (Join-Path $dir ([IO.Path]::GetFileName(([Uri]$g.url).AbsolutePath)))
    if ($g.include) {
      foreach ($p in $g.include.PSObject.Properties) {
        Save-File $p.Value.url (Join-Path $dir ($p.Name -replace '/', '\'))
      }
    }
    [void]$Done.Add("model/$id")
  } catch { Write-Host "   ! failed: $($_.Exception.Message)" -ForegroundColor Red; [void]$Failed.Add("model/$id") }
}

# ------------------------------------------------------------------ ambientCG materials (1K-JPG)
Step "ambientCG materials (1K-JPG)"
foreach ($a in $AmbientCG) {
  try {
    Write-Host " - search '$($a.q)'  ($($a.use))"
    $r = Invoke-RestMethod -Uri "https://ambientcg.com/api/v2/full_json?type=Material&q=$($a.q)&sort=Popular&limit=$($a.n)" -Headers $Headers
    if (-not $r.foundAssets) { throw "nothing found" }
    foreach ($asset in $r.foundAssets) {
      $id = $asset.assetId
      $dir = Join-Path $Root "ambientcg\$id"
      if (Test-Path $dir) { Write-Host "   = already there: $id" -ForegroundColor DarkGray; [void]$Done.Add("ambientcg/$id"); continue }
      $zip = Join-Path $Root "ambientcg\$($id)_1K-JPG.zip"
      Save-File "https://ambientcg.com/get?file=$($id)_1K-JPG.zip" $zip
      Expand-Archive -Path $zip -DestinationPath $dir -Force
      Remove-Item $zip
      Write-Host "   unpacked $id" -ForegroundColor Green
      [void]$Done.Add("ambientcg/$id")
    }
  } catch { Write-Host "   ! failed: $($_.Exception.Message)" -ForegroundColor Red; [void]$Failed.Add("ambientcg/$($a.q)") }
}

# ------------------------------------------------------------------ credits + summary
@"
FL-01 Factory Game - third-party assets
All assets below are CC0 (public domain).
Poly Haven  https://polyhaven.com   (HDRIs, textures, models)
ambientCG   https://ambientcg.com   (materials)
Downloaded $(Get-Date -Format 'yyyy-MM-dd HH:mm'):
$($Done -join "`r`n")
"@ | Set-Content -Path (Join-Path $Root 'CREDITS.txt') -Encoding UTF8

Write-Host ""
Write-Host "Done: $($Done.Count) assets." -ForegroundColor Yellow
if ($Failed.Count) { Write-Host "Failed ($($Failed.Count)): $($Failed -join ', ')  -> run the file again, or tell Claude." -ForegroundColor Red }
$size = (Get-ChildItem $Root -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Folder size: {0:N0} MB" -f $size)
