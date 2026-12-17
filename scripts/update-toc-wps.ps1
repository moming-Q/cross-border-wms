param(
  [string]$ReportsDir = (Join-Path $PSScriptRoot '..\docs\reports')
)

$ErrorActionPreference = 'Stop'
$resolvedDir = (Resolve-Path $ReportsDir).Path

$docxFiles = @(
  '01-项目开发计划-项目22.docx',
  '02-需求规格说明书-项目22.docx',
  '03-概要设计说明书-项目22.docx',
  '04-详细设计说明书-项目22.docx'
)

$word = $null
try {
  try {
    $word = New-Object -ComObject 'KWPS.Application'
  } catch {
    $word = New-Object -ComObject 'Word.Application'
  }
  $word.Visible = $false
  $word.DisplayAlerts = 0

  foreach ($name in $docxFiles) {
    $full = Join-Path $resolvedDir $name
    if (-not (Test-Path $full)) {
      Write-Warning "跳过不存在的文件: $full"
      continue
    }
    $doc = $word.Documents.Open($full, $false, $false)
    try {
      foreach ($toc in $doc.TablesOfContents) {
        $toc.Update()
      }
      $doc.Fields.Update() | Out-Null
      $doc.Repaginate()
      $pages = $doc.ComputeStatistics(2)
      $doc.Save()
      Write-Output "[TOC UPDATED] $name ($pages pages)"
    } finally {
      $doc.Close(0)
    }
  }
} finally {
  if ($word -ne $null) {
    if ($word.Documents.Count -eq 0) {
      $word.Quit()
    }
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
  }
}
