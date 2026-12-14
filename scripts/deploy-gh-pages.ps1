# Builds PixMark Studio for GitHub Pages and publishes dist/ to the gh-pages
# branch of the repository. Run from the project root:
#   powershell -ExecutionPolicy Bypass -File scripts/deploy-gh-pages.ps1
# Needs Git for Windows (git push signs in through Git Credential Manager).
param(
  [string]$Repo = 'https://github.com/inoeredhat-ux/pixmark-studio.git',
  [string]$BasePath = '/pixmark-studio/'
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  foreach ($p in @("$env:ProgramFiles\Git\cmd", "$env:LOCALAPPDATA\Programs\Git\cmd")) {
    if (Test-Path "$p\git.exe") { $env:Path = "$p;$env:Path"; break }
  }
}

Push-Location $root
try {
  $env:BASE_PATH = $BasePath
  npm run build
  if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
  npx vitest run tests/offline.test.ts
  if ($LASTEXITCODE -ne 0) { throw 'Offline checks failed' }
} finally {
  Remove-Item Env:BASE_PATH -ErrorAction SilentlyContinue
  Pop-Location
}

$out = Join-Path ([IO.Path]::GetTempPath()) ('pixmark-gh-pages-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
Copy-Item -Path (Join-Path $root 'dist\*') -Destination $out -Recurse
# Let GitHub Pages serve every file as-is (no Jekyll processing).
New-Item -ItemType File -Path (Join-Path $out '.nojekyll') | Out-Null

Push-Location $out
try {
  git init -q -b gh-pages
  # Publish the build byte-for-byte (no CRLF conversion).
  git config core.autocrlf false
  git add -A
  git -c user.name='PixMark Deploy' -c user.email='deploy@users.noreply.github.com' commit -q -m "Deploy PixMark Studio $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  git push --force $Repo gh-pages
  if ($LASTEXITCODE -ne 0) { throw 'git push failed' }
} finally {
  Pop-Location
  Remove-Item -Recurse -Force $out -ErrorAction SilentlyContinue
}
Write-Host "Published. Site: https://inoeredhat-ux.github.io$BasePath"
